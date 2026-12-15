import { detachPageMedia, lockPageForMedia } from "./page-media.service.js";
import { Prisma, type PrismaClient } from "../../generated/prisma/client.js";
import type { CreatePageInput, PageListQuery, UpdatePageInput } from "./page-input.js";
import {
  PageSlugConflictError,
  type PageRepository,
  type PageRecord,
  type PageSummary,
  type DraftWriteResult,
} from "./page-repository.js";

const summarySelect = {
  id: true,
  title: true,
  slug: true,
  status: true,
  createdById: true,
  updatedById: true,
  publishedAt: true,
  createdAt: true,
  updatedAt: true,
} satisfies Prisma.PageSelect;
export function pageListWhere(query: PageListQuery): Prisma.PageWhereInput {
  const search = query.search?.replace(/[\\%_]/g, (character) => `\\${character}`);
  return {
    ...(query.status ? { status: query.status } : {}),
    ...(search
      ? {
          OR: [
            { title: { contains: search, mode: "insensitive" as const } },
            { slug: { contains: search, mode: "insensitive" as const } },
          ],
        }
      : {}),
  };
}
function normalizeWriteError(error: unknown): never {
  // The only caller-controlled unique field in these writes is slug.
  if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
    throw new PageSlugConflictError();
  }
  throw error;
}
export class PrismaPageRepository implements PageRepository {
  constructor(private readonly db: PrismaClient) {}
  async create(input: CreatePageInput, actorId: string): Promise<PageRecord> {
    try {
      return await this.db.page.create({
        data: {
          title: input.title,
          slug: input.slug,
          body: input.body,
          status: "DRAFT",
          createdById: actorId,
          updatedById: actorId,
        },
      });
    } catch (error) {
      normalizeWriteError(error);
    }
  }
  async findById(id: string): Promise<PageRecord | null> {
    return this.db.page.findUnique({ where: { id } });
  }
  async findBySlug(slug: string): Promise<PageRecord | null> {
    return this.db.page.findUnique({ where: { slug } });
  }
  async findTakenSlugs(candidates: string[], excludePageId: string | undefined): Promise<string[]> {
    const rows = await this.db.page.findMany({
      where: { slug: { in: candidates }, ...(excludePageId ? { id: { not: excludePageId } } : {}) },
      select: { slug: true },
    });
    return rows.map((row) => row.slug);
  }
  async findPage(query: PageListQuery): Promise<{ items: PageSummary[]; total: number }> {
    const where = pageListWhere(query);
    const [total, items] = await this.db.$transaction(
      [
        this.db.page.count({ where }),
        this.db.page.findMany({
          where,
          select: summarySelect,
          skip: (query.page - 1) * query.limit,
          take: query.limit,
          orderBy: [{ [query.sortBy]: query.sortOrder }, { id: "asc" }],
        }),
      ],
      { isolationLevel: "RepeatableRead" },
    );
    return { items, total };
  }
  async updateDraft(
    id: string,
    input: UpdatePageInput,
    actorId: string,
  ): Promise<DraftWriteResult<PageRecord>> {
    try {
      const rows = await this.db.page.updateManyAndReturn({
        where: { id, status: "DRAFT" },
        data: {
          ...(input.title !== undefined ? { title: input.title } : {}),
          ...(input.slug !== undefined ? { slug: input.slug } : {}),
          ...(input.body !== undefined ? { body: input.body } : {}),
          updatedById: actorId,
        },
      });
      const row = rows[0];
      if (row) return { kind: "updated", value: row };
      return (await this.findById(id)) ? { kind: "conflict" } : { kind: "missing" };
    } catch (error) {
      normalizeWriteError(error);
    }
  }
  async deleteDraft(id: string): Promise<DraftWriteResult<null>> {
    return this.db.$transaction(
      async (tx): Promise<DraftWriteResult<null>> => {
        const page = await lockPageForMedia(tx, id);
        if (!page) return { kind: "missing" };
        if (page.status !== "DRAFT") return { kind: "conflict" };
        // Archived and published workflow history must survive application deletion.
        if (
          await tx.pageRevision.count({
            where: {
              pageId: id,
              legacyBaseline: false,
              OR: [{ state: "PUBLISHED" }, { archivedAt: { not: null } }],
            },
          })
        )
          return { kind: "conflict" };
        await detachPageMedia(tx, id);
        await tx.page.delete({ where: { id } });
        return { kind: "updated", value: null };
      },
      { isolationLevel: "ReadCommitted" },
    );
  }
}
