import { contentSearchInputSchema, type ContentSearchMatch } from "@corporate-web/contracts";
import type { PrismaClient } from "../../generated/prisma/client.js";
import { checkBlogSnapshot, hashBlogSource } from "../blog/blog-publication-policy.js";
import { publicPageInclude, resolvePublicVariant } from "../localization/public-page.repository.js";

const candidateLimit = 50;
type Candidate = { kind: "PAGE" | "BLOG"; id: string; slug: string; revision_id: string | null };

export class ContentSearchRepository {
  constructor(private readonly db: PrismaClient) {}

  // All candidate lookups and visibility validation share one database snapshot.
  // This is deliberately bounded candidate discovery, not final ranked pagination.
  async findMatches(input: unknown): Promise<ContentSearchMatch[]> {
    const { locale, query } = contentSearchInputSchema.parse(input);
    return this.db.$transaction(
      async (tx) => {
        const candidates = await tx.$queryRaw<Candidate[]>`
        SELECT kind, id, slug, revision_id
        FROM corp_search_candidates(${locale}::text, ${query}::text, ${candidateLimit}::int)
      `;
        const pageIds = candidates.filter((row) => row.kind === "PAGE").map((row) => row.id);
        const revisionIds = candidates.flatMap((row) =>
          row.kind === "BLOG" && row.revision_id ? [row.revision_id] : [],
        );
        const pages = pageIds.length
          ? await tx.page.findMany({
              where: { id: { in: pageIds }, status: "PUBLISHED", publishedAt: { not: null } },
              include: publicPageInclude,
            })
          : [];
        const revisions = revisionIds.length
          ? await tx.blogRevision.findMany({
              where: { id: { in: revisionIds }, state: "PUBLISHED", retiredAt: null },
              select: {
                id: true,
                postId: true,
                snapshot: true,
                sourceHash: true,
                publishedAt: true,
              },
            })
          : [];
        const pageMap = new Map(pages.map((page) => [page.id, page]));
        const revisionMap = new Map(revisions.map((revision) => [revision.id, revision]));
        const matches: ContentSearchMatch[] = [];
        for (const candidate of candidates) {
          if (candidate.kind === "PAGE") {
            const page = pageMap.get(candidate.id);
            const selected = page && resolvePublicVariant(page, locale);
            if (!selected || selected.slug !== candidate.slug) continue;
            matches.push({
              kind: "PAGE",
              id: candidate.id,
              locale,
              slug: selected.slug,
              title: selected.title,
              publishedAt: selected.publishedAt,
            });
          } else if (candidate.kind === "BLOG" && candidate.revision_id) {
            const revision = revisionMap.get(candidate.revision_id);
            if (!revision?.publishedAt || revision.postId !== candidate.id) continue;
            const { snapshot } = checkBlogSnapshot(revision.snapshot);
            if (
              !snapshot ||
              hashBlogSource(snapshot) !== revision.sourceHash ||
              snapshot[locale].slug !== candidate.slug
            )
              continue;
            matches.push({
              kind: "BLOG",
              id: candidate.id,
              locale,
              slug: snapshot[locale].slug,
              title: snapshot[locale].title,
              publishedAt: revision.publishedAt.toISOString(),
            });
          }
        }
        return matches;
      },
      { isolationLevel: "RepeatableRead", timeout: 15000 },
    );
  }
}
