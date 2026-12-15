import {
  rankedContentSearchQuerySchema,
  type RankedContentSearchItem,
  type RankedContentSearchResult,
} from "@corporate-web/contracts";
import type { PrismaClient } from "../../generated/prisma/client.js";
import { checkBlogSnapshot, hashBlogSource } from "../blog/blog-publication-policy.js";
import { publicPageInclude, resolvePublicVariant } from "../localization/public-page.repository.js";
import { AppError } from "../../utils/app-error.js";
import { collectSearchText, searchSnippet } from "./search-snippet.js";

type Candidate = {
  kind: "PAGE" | "BLOG";
  id: string;
  slug: string;
  revision_id: string | null;
  score: number;
};
const scanLimit = 1000;
const batchSize = 25;
export class RankedContentSearchRepository {
  constructor(private readonly db: PrismaClient) {}
  async search(input: unknown): Promise<RankedContentSearchResult> {
    const { locale, query, kind, categoryId, tagId, page, limit } =
      rankedContentSearchQuerySchema.parse(input);
    const offset = (page - 1) * limit;
    return this.db.$transaction(
      async (tx) => {
        const candidates = await tx.$queryRaw<Candidate[]>`
        SELECT kind, id, slug, revision_id, score
        FROM corp_ranked_search_candidates(${locale}::text, ${query}::text,
          ${kind === "ALL" ? null : kind}::text, ${categoryId ?? null}::uuid, ${tagId ?? null}::uuid)
        ORDER BY score DESC, kind ASC, id ASC
      `;
        const matches: RankedContentSearchItem[] = [];
        for (let start = 0; start < Math.min(candidates.length, scanLimit); start += batchSize) {
          const batch = candidates.slice(start, Math.min(start + batchSize, scanLimit));
          const pageIds = batch.filter((row) => row.kind === "PAGE").map((row) => row.id);
          const revisionIds = batch.flatMap((row) =>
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
          const pageMap = new Map(pages.map((row) => [row.id, row]));
          const revisionMap = new Map(revisions.map((row) => [row.id, row]));
          for (const candidate of batch) {
            if (candidate.kind === "PAGE") {
              const source = pageMap.get(candidate.id);
              const selected = source && resolvePublicVariant(source, locale);
              if (!selected || selected.slug !== candidate.slug) continue;
              matches.push({
                kind: "PAGE",
                id: candidate.id,
                locale,
                slug: selected.slug,
                title: selected.title,
                publishedAt: selected.publishedAt,
                score: candidate.score,
                snippet: searchSnippet(
                  [selected.body ?? "", ...collectSearchText(selected.blocks), selected.title],
                  query,
                  locale,
                ),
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
              if (
                categoryId &&
                !snapshot.categories.some(
                  (item) => item.id.toLowerCase() === categoryId.toLowerCase(),
                )
              )
                continue;
              if (
                tagId &&
                !snapshot.tags.some((item) => item.id.toLowerCase() === tagId.toLowerCase())
              )
                continue;
              const selected = snapshot[locale];
              matches.push({
                kind: "BLOG",
                id: candidate.id,
                locale,
                slug: selected.slug,
                title: selected.title,
                publishedAt: revision.publishedAt.toISOString(),
                score: candidate.score,
                snippet: searchSnippet(
                  [
                    selected.excerpt,
                    ...collectSearchText(selected.body),
                    selected.title,
                    snapshot.author.displayName,
                    ...snapshot.categories.map((item) => item[locale].name),
                    ...snapshot.tags.map((item) => item[locale].name),
                  ],
                  query,
                  locale,
                ),
              });
            }
            if (matches.length > offset + limit)
              return {
                items: matches.slice(offset, offset + limit),
                page,
                limit,
                hasNext: page < 20,
              };
          }
        }
        if (candidates.length > scanLimit)
          throw new AppError(
            "Search scan budget exceeded; narrow the query",
            503,
            "SEARCH_SCAN_LIMIT",
          );
        return { items: matches.slice(offset, offset + limit), page, limit, hasNext: false };
      },
      { isolationLevel: "RepeatableRead", timeout: 15000 },
    );
  }
}
