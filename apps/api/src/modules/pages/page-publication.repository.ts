import { assertLocalizedPublicationReady } from "../page-builder/block-publication.js";
import { RESERVED_PAGE_SLUGS } from "@corporate-web/contracts";
import type { PrismaClient } from "../../generated/prisma/client.js";
import type { PageRecord } from "./page-repository.js";

export type PublicationWriteResult =
  { kind: "updated"; value: PageRecord } | { kind: "missing" } | { kind: "conflict" };
export type PublishedPageRecord = Pick<
  PageRecord,
  "title" | "slug" | "body" | "seoTitle" | "seoDescription" | "publishedAt"
>;
export interface PagePublicationRepository {
  publish(id: string, actorId: string): Promise<PublicationWriteResult>;
  unpublish(id: string, actorId: string): Promise<PublicationWriteResult>;
  findPublishedBySlug(slug: string): Promise<PublishedPageRecord | null>;
}

export class PrismaPagePublicationRepository implements PagePublicationRepository {
  constructor(private readonly db: PrismaClient) {}

  async publish(id: string, actorId: string): Promise<PublicationWriteResult> {
    return this.db.$transaction(
      async (tx): Promise<PublicationWriteResult> => {
        await tx.$queryRaw`SELECT id FROM pages WHERE id = ${id}::uuid FOR UPDATE`;
        const page = await tx.page.findUnique({
          where: { id },
          select: { status: true, slug: true },
        });
        if (!page) return { kind: "missing" };
        // Legacy publication is not allowed once a page uses editorial revisions.
        if (await tx.pageRevision.count({ where: { pageId: id, legacyBaseline: false } }))
          return { kind: "conflict" };
        if (page.status !== "DRAFT" || RESERVED_PAGE_SLUGS.some((slug) => slug === page.slug))
          return { kind: "conflict" };
        await assertLocalizedPublicationReady(tx, id);
        const value = await tx.page.update({
          where: { id },
          data: { status: "PUBLISHED", publishedAt: new Date(), updatedById: actorId },
        });
        return { kind: "updated", value };
      },
      { isolationLevel: "ReadCommitted", maxWait: 5000, timeout: 15000 },
    );
  }

  async unpublish(id: string, actorId: string): Promise<PublicationWriteResult> {
    return this.db.$transaction(
      async (tx): Promise<PublicationWriteResult> => {
        await tx.$queryRaw`SELECT id FROM pages WHERE id = ${id}::uuid FOR UPDATE`;
        const page = await tx.page.findUnique({ where: { id }, select: { status: true } });
        if (!page) return { kind: "missing" };
        if (page.status !== "PUBLISHED") return { kind: "conflict" };
        // Workflow-managed pages must use the audited/versioned unpublish endpoint.
        if (
          await tx.pageRevision.count({
            where: { pageId: id, legacyBaseline: false, archivedAt: null },
          })
        )
          return { kind: "conflict" };
        const value = await tx.page.update({
          where: { id },
          data: { status: "DRAFT", publishedAt: null, updatedById: actorId },
        });
        return { kind: "updated", value };
      },
      { isolationLevel: "ReadCommitted", maxWait: 5000, timeout: 15000 },
    );
  }

  async findPublishedBySlug(slug: string): Promise<PublishedPageRecord | null> {
    return this.db.page.findFirst({
      where: {
        slug: { equals: slug, notIn: [...RESERVED_PAGE_SLUGS] },
        status: "PUBLISHED",
        publishedAt: { not: null },
      },
      select: {
        title: true,
        slug: true,
        body: true,
        seoTitle: true,
        seoDescription: true,
        publishedAt: true,
      },
    });
  }
}
