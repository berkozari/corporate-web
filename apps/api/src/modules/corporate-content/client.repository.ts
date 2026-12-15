import type {
  CreateClientInput,
  ClientListQuery,
  ClientTranslationInput,
  UpdateClientInput,
} from "@corporate-web/contracts";
import type { Prisma, PrismaClient } from "../../generated/prisma/client.js";
import { AppError } from "../../utils/app-error.js";
import { attachMediaReference, detachMediaReference } from "../media/media-deletion.js";

const summarySelect = {
  id: true,
  name: true,
  position: true,
  isVisible: true,
  isFeatured: true,
  createdAt: true,
  updatedAt: true,
} satisfies Prisma.ClientSelect;
export function clientListWhere(query: ClientListQuery): Prisma.ClientWhereInput {
  const search = query.search?.replace(/[\\%_]/g, (value) => `\\${value}`);
  return {
    ...(query.isVisible === undefined ? {} : { isVisible: query.isVisible }),
    ...(query.isFeatured === undefined ? {} : { isFeatured: query.isFeatured }),
    ...(search
      ? {
          OR: [
            { name: { contains: search, mode: "insensitive" as const } },
            {
              translations: {
                some: { locale: "tr", name: { contains: search, mode: "insensitive" as const } },
              },
            },
          ],
        }
      : {}),
  };
}
function missing() {
  return new AppError("Client not found", 404, "NOT_FOUND");
}
export function clientMediaKey(id: string) {
  return `corporate:client:${id.toLowerCase()}:logo`;
}
async function currentLogo(tx: Prisma.TransactionClient, id: string) {
  const rows = await tx.mediaReference.findMany({
    where: { ownerKey: clientMediaKey(id) },
    select: { mediaAssetId: true },
    take: 2,
  });
  if (rows.length > 1) throw new Error("Duplicate client logo references");
  return rows[0]?.mediaAssetId ?? null;
}
async function replaceLogo(tx: Prisma.TransactionClient, id: string, next: string | null) {
  const before = await currentLogo(tx, id);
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
    if (before !== null) await detachMediaReference(tx, before, clientMediaKey(id));
    if (next !== null) await attachMediaReference(tx, next, clientMediaKey(id));
  }
  return { logoMediaId: next };
}
export class ClientRepository {
  constructor(private readonly db: PrismaClient) {}
  private async withClient<T>(
    id: string,
    action: (tx: Prisma.TransactionClient) => Promise<T>,
  ): Promise<T> {
    return this.db.$transaction(
      async (tx) => {
        await tx.$queryRaw`SELECT id FROM clients WHERE id = ${id}::uuid FOR UPDATE`;
        if (!(await tx.client.findUnique({ where: { id }, select: { id: true } }))) throw missing();
        return action(tx);
      },
      { isolationLevel: "ReadCommitted" },
    );
  }
  create(data: CreateClientInput) {
    return this.db.client.create({ data });
  }
  async detail(id: string) {
    const row = await this.db.client.findUnique({ where: { id } });
    if (!row) throw missing();
    return row;
  }
  async list(query: ClientListQuery) {
    const where = clientListWhere(query);
    const [total, items] = await this.db.$transaction(
      [
        this.db.client.count({ where }),
        this.db.client.findMany({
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
  update(id: string, data: UpdateClientInput) {
    return this.withClient(id, (tx) => tx.client.update({ where: { id }, data }));
  }
  async remove(id: string) {
    await this.withClient(id, async (tx) => {
      await replaceLogo(tx, id, null);
      await tx.client.delete({ where: { id } });
    });
  }
  async translations(id: string) {
    // Single relation query with a consistent transaction snapshot.
    return this.withClient(id, (tx) =>
      tx.clientTranslation.findMany({ where: { clientId: id }, orderBy: { locale: "asc" } }),
    );
  }
  async translation(id: string) {
    return this.withClient(id, async (tx) => {
      const row = await tx.clientTranslation.findUnique({
        where: { clientId_locale: { clientId: id, locale: "tr" } },
      });
      if (!row) throw new AppError("Client translation not found", 404, "NOT_FOUND");
      return row;
    });
  }
  putTranslation(id: string, data: ClientTranslationInput) {
    return this.withClient(id, async (tx) => {
      const row = await tx.clientTranslation.upsert({
        where: { clientId_locale: { clientId: id, locale: "tr" } },
        create: { clientId: id, ...data },
        update: { name: data.name, description: data.description },
      });
      await tx.client.update({ where: { id }, data: { updatedAt: new Date() } });
      return row;
    });
  }
  async removeTranslation(id: string) {
    await this.withClient(id, async (tx) => {
      const result = await tx.clientTranslation.deleteMany({
        where: { clientId: id, locale: "tr" },
      });
      if (!result.count) throw new AppError("Client translation not found", 404, "NOT_FOUND");
      await tx.client.update({ where: { id }, data: { updatedAt: new Date() } });
    });
  }
  media(id: string) {
    return this.withClient(id, async (tx) => ({ logoMediaId: await currentLogo(tx, id) }));
  }
  setMedia(id: string, mediaId: string | null) {
    return this.withClient(id, async (tx) => {
      const result = await replaceLogo(tx, id, mediaId);
      await tx.client.update({ where: { id }, data: { updatedAt: new Date() } });
      return result;
    });
  }
}
