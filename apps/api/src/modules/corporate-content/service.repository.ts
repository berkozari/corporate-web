import type {
  CreateServiceInput,
  ServiceListQuery,
  ServiceTranslationInput,
  UpdateServiceInput,
} from "@corporate-web/contracts";
import type { Prisma, PrismaClient } from "../../generated/prisma/client.js";
import { AppError } from "../../utils/app-error.js";
import { attachMediaReference, detachMediaReference } from "../media/media-deletion.js";

const summarySelect = {
  id: true,
  title: true,
  slug: true,
  summary: true,
  position: true,
  isVisible: true,
  isFeatured: true,
  createdAt: true,
  updatedAt: true,
} satisfies Prisma.ServiceSelect;
export function serviceListWhere(query: ServiceListQuery): Prisma.ServiceWhereInput {
  const search = query.search?.replace(/[\\%_]/g, (value) => `\\${value}`);
  return {
    ...(query.isVisible === undefined ? {} : { isVisible: query.isVisible }),
    ...(query.isFeatured === undefined ? {} : { isFeatured: query.isFeatured }),
    ...(search
      ? {
          OR: [
            { title: { contains: search, mode: "insensitive" as const } },
            { slug: { contains: search, mode: "insensitive" as const } },
            {
              translations: {
                some: {
                  locale: "tr",
                  OR: [
                    { title: { contains: search, mode: "insensitive" as const } },
                    { slug: { contains: search, mode: "insensitive" as const } },
                  ],
                },
              },
            },
          ],
        }
      : {}),
  };
}
function missing() {
  return new AppError("Service not found", 404, "NOT_FOUND");
}
export function serviceMediaKey(id: string) {
  return `corporate:service:${id.toLowerCase()}:cover`;
}
async function currentCover(tx: Prisma.TransactionClient, id: string) {
  const rows = await tx.mediaReference.findMany({
    where: { ownerKey: serviceMediaKey(id) },
    select: { mediaAssetId: true },
    take: 2,
  });
  if (rows.length > 1) throw new Error("Duplicate service media references");
  return rows[0]?.mediaAssetId ?? null;
}
async function replaceCover(tx: Prisma.TransactionClient, id: string, next: string | null) {
  const before = await currentCover(tx, id);
  for (const mediaId of [
    ...new Set([before, next].filter((value): value is string => value !== null)),
  ].sort()) {
    await tx.$queryRaw`SELECT id FROM media_assets WHERE id = ${mediaId}::uuid FOR UPDATE`;
  }
  if (next !== null) {
    const asset = await tx.mediaAsset.findUnique({
      where: { id: next },
      select: { status: true, kind: true },
    });
    if (!asset) throw new AppError("Media asset not found", 404, "NOT_FOUND");
    if (asset.status !== "READY" || asset.kind !== "IMAGE")
      throw new AppError("Only ready images can be selected", 409, "MEDIA_STATE_CONFLICT");
  }
  if (before !== next) {
    if (before !== null) await detachMediaReference(tx, before, serviceMediaKey(id));
    if (next !== null) await attachMediaReference(tx, next, serviceMediaKey(id));
  }
  return { coverMediaId: next };
}
export class ServiceRepository {
  constructor(private readonly db: PrismaClient) {}
  private async withService<T>(
    id: string,
    action: (tx: Prisma.TransactionClient) => Promise<T>,
  ): Promise<T> {
    return this.db.$transaction(
      async (tx) => {
        await tx.$queryRaw`SELECT id FROM services WHERE id = ${id}::uuid FOR UPDATE`;
        if (!(await tx.service.findUnique({ where: { id }, select: { id: true } })))
          throw missing();
        return action(tx);
      },
      { isolationLevel: "ReadCommitted" },
    );
  }
  create(data: CreateServiceInput) {
    return this.db.service.create({ data });
  }
  async detail(id: string) {
    const row = await this.db.service.findUnique({ where: { id } });
    if (!row) throw missing();
    return row;
  }
  async list(query: ServiceListQuery) {
    const where = serviceListWhere(query);
    const [total, items] = await this.db.$transaction(
      [
        this.db.service.count({ where }),
        this.db.service.findMany({
          where,
          select: summarySelect,
          skip: (query.page - 1) * query.limit,
          take: query.limit,
          orderBy: [{ [query.sortBy]: query.sortOrder }, { id: "asc" }],
        }),
      ],
      { isolationLevel: "RepeatableRead" },
    );
    return { total, items };
  }
  update(id: string, data: UpdateServiceInput) {
    return this.withService(id, (tx) => tx.service.update({ where: { id }, data }));
  }
  async remove(id: string) {
    await this.withService(id, async (tx) => {
      await replaceCover(tx, id, null);
      await tx.service.delete({ where: { id } });
    });
  }
  async translations(id: string) {
    // Single relation query with a consistent transaction snapshot.
    return this.withService(id, (tx) =>
      tx.serviceTranslation.findMany({ where: { serviceId: id }, orderBy: { locale: "asc" } }),
    );
  }
  async translation(id: string) {
    return this.withService(id, async (tx) => {
      const row = await tx.serviceTranslation.findUnique({
        where: { serviceId_locale: { serviceId: id, locale: "tr" } },
      });
      if (!row) throw new AppError("Service translation not found", 404, "NOT_FOUND");
      return row;
    });
  }
  putTranslation(id: string, data: ServiceTranslationInput) {
    return this.withService(id, async (tx) => {
      const row = await tx.serviceTranslation.upsert({
        where: { serviceId_locale: { serviceId: id, locale: "tr" } },
        create: { serviceId: id, ...data },
        update: { title: data.title, slug: data.slug, summary: data.summary, body: data.body },
      });
      await tx.service.update({ where: { id }, data: { updatedAt: new Date() } });
      return row;
    });
  }
  async removeTranslation(id: string) {
    await this.withService(id, async (tx) => {
      const result = await tx.serviceTranslation.deleteMany({
        where: { serviceId: id, locale: "tr" },
      });
      if (!result.count) throw new AppError("Service translation not found", 404, "NOT_FOUND");
      await tx.service.update({ where: { id }, data: { updatedAt: new Date() } });
    });
  }
  media(id: string) {
    return this.withService(id, async (tx) => ({ coverMediaId: await currentCover(tx, id) }));
  }
  setMedia(id: string, mediaId: string | null) {
    return this.withService(id, async (tx) => {
      const result = await replaceCover(tx, id, mediaId);
      await tx.service.update({ where: { id }, data: { updatedAt: new Date() } });
      return result;
    });
  }
}
