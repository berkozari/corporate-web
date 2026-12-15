import type {
  CreateCaseStudyInput,
  CaseStudyListQuery,
  CaseStudyTranslationInput,
  UpdateCaseStudyInput,
} from "@corporate-web/contracts";
import type { Prisma, PrismaClient } from "../../generated/prisma/client.js";
import { AppError } from "../../utils/app-error.js";
import { attachMediaReference, detachMediaReference } from "../media/media-deletion.js";

const summarySelect = {
  id: true,
  title: true,
  slug: true,
  projectId: true,
  position: true,
  isVisible: true,
  isFeatured: true,
  createdAt: true,
  updatedAt: true,
} satisfies Prisma.CaseStudySelect;
export function caseStudyListWhere(query: CaseStudyListQuery): Prisma.CaseStudyWhereInput {
  const search = query.search?.replace(/[\\%_]/g, (value) => `\\${value}`);
  return {
    ...(query.projectId === undefined ? {} : { projectId: query.projectId }),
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
  return new AppError("CaseStudy not found", 404, "NOT_FOUND");
}
export function caseStudyMediaKey(id: string) {
  return `corporate:case-study:${id.toLowerCase()}:cover`;
}
async function currentCover(tx: Prisma.TransactionClient, id: string) {
  const rows = await tx.mediaReference.findMany({
    where: { ownerKey: caseStudyMediaKey(id) },
    select: { mediaAssetId: true },
    take: 2,
  });
  if (rows.length > 1) throw new Error("Duplicate caseStudy media references");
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
    if (before !== null) await detachMediaReference(tx, before, caseStudyMediaKey(id));
    if (next !== null) await attachMediaReference(tx, next, caseStudyMediaKey(id));
  }
  return { coverMediaId: next };
}
export class CaseStudyRepository {
  constructor(private readonly db: PrismaClient) {}
  private async withCaseStudy<T>(
    id: string,
    action: (tx: Prisma.TransactionClient) => Promise<T>,
  ): Promise<T> {
    return this.db.$transaction(
      async (tx) => {
        await tx.$queryRaw`SELECT id FROM case_studies WHERE id = ${id}::uuid FOR UPDATE`;
        if (!(await tx.caseStudy.findUnique({ where: { id }, select: { id: true } })))
          throw missing();
        return action(tx);
      },
      { isolationLevel: "ReadCommitted" },
    );
  }
  create(data: CreateCaseStudyInput) {
    return this.db.$transaction(
      async (tx) => {
        await tx.$queryRaw`SELECT id FROM projects WHERE id = ${data.projectId}::uuid FOR UPDATE`;
        if (
          !(await tx.project.findUnique({ where: { id: data.projectId }, select: { id: true } }))
        ) {
          throw new AppError("Project not found", 404, "NOT_FOUND");
        }
        if (
          await tx.caseStudy.findUnique({
            where: { projectId: data.projectId },
            select: { id: true },
          })
        ) {
          throw new AppError(
            "Project already has a case study",
            409,
            "CASE_STUDY_PROJECT_CONFLICT",
          );
        }
        return tx.caseStudy.create({ data });
      },
      { isolationLevel: "ReadCommitted" },
    );
  }
  async detail(id: string) {
    const row = await this.db.caseStudy.findUnique({ where: { id } });
    if (!row) throw missing();
    return row;
  }
  async list(query: CaseStudyListQuery) {
    const where = caseStudyListWhere(query);
    const [total, items] = await this.db.$transaction(
      [
        this.db.caseStudy.count({ where }),
        this.db.caseStudy.findMany({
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
  update(id: string, data: UpdateCaseStudyInput) {
    return this.withCaseStudy(id, (tx) => tx.caseStudy.update({ where: { id }, data }));
  }
  async remove(id: string) {
    await this.withCaseStudy(id, async (tx) => {
      await replaceCover(tx, id, null);
      await tx.caseStudy.delete({ where: { id } });
    });
  }
  async translations(id: string) {
    // Single relation query with a consistent transaction snapshot.
    return this.withCaseStudy(id, (tx) =>
      tx.caseStudyTranslation.findMany({ where: { caseStudyId: id }, orderBy: { locale: "asc" } }),
    );
  }
  async translation(id: string) {
    return this.withCaseStudy(id, async (tx) => {
      const row = await tx.caseStudyTranslation.findUnique({
        where: { caseStudyId_locale: { caseStudyId: id, locale: "tr" } },
      });
      if (!row) throw new AppError("CaseStudy translation not found", 404, "NOT_FOUND");
      return row;
    });
  }
  putTranslation(id: string, data: CaseStudyTranslationInput) {
    return this.withCaseStudy(id, async (tx) => {
      const row = await tx.caseStudyTranslation.upsert({
        where: { caseStudyId_locale: { caseStudyId: id, locale: "tr" } },
        create: { caseStudyId: id, ...data },
        update: {
          title: data.title,
          slug: data.slug,
          problem: data.problem,
          solution: data.solution,
          outcome: data.outcome,
        },
      });
      await tx.caseStudy.update({ where: { id }, data: { updatedAt: new Date() } });
      return row;
    });
  }
  async removeTranslation(id: string) {
    await this.withCaseStudy(id, async (tx) => {
      const result = await tx.caseStudyTranslation.deleteMany({
        where: { caseStudyId: id, locale: "tr" },
      });
      if (!result.count) throw new AppError("CaseStudy translation not found", 404, "NOT_FOUND");
      await tx.caseStudy.update({ where: { id }, data: { updatedAt: new Date() } });
    });
  }
  media(id: string) {
    return this.withCaseStudy(id, async (tx) => ({ coverMediaId: await currentCover(tx, id) }));
  }
  setMedia(id: string, mediaId: string | null) {
    return this.withCaseStudy(id, async (tx) => {
      const result = await replaceCover(tx, id, mediaId);
      await tx.caseStudy.update({ where: { id }, data: { updatedAt: new Date() } });
      return result;
    });
  }
}
