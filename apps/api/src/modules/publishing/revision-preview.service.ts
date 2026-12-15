import { createHash, randomBytes } from "node:crypto";
import {
  pageBlockContentSchema,
  previewIssueSchema,
  previewResolveSchema,
  revisionPreviewSchema,
  type SiteLocale,
  type RevisionSnapshot,
} from "@corporate-web/contracts";
import type { Prisma, PrismaClient } from "../../generated/prisma/client.js";
import { AppError } from "../../utils/app-error.js";
import { normalizeRevisionSnapshot } from "./revision-snapshot.js";
export function digestPreviewToken(token: string): string {
  return createHash("sha256").update(token, "utf8").digest("hex");
}
function unavailable(): never {
  throw new AppError("Preview unavailable", 404, "NOT_FOUND");
}
function conflict(): never {
  throw new AppError("Revision state or version changed", 409, "REVISION_CONFLICT");
}
function invalid(): never {
  throw new AppError("Invalid preview input", 400, "VALIDATION_ERROR");
}
export function selectPreviewContent(snapshot: RevisionSnapshot, locale: SiteLocale) {
  const translated = snapshot.translations.find((item) => item.locale === locale);
  if (locale === "tr" && !translated) return unavailable();
  const source = locale === "en" ? snapshot.page : translated;
  if (!source) return unavailable();
  const page = {
    title: source.title,
    slug: source.slug,
    body: source.body,
    seoTitle: source.seoTitle,
    seoDescription: source.seoDescription,
  };
  const blocks = snapshot.blocks
    .filter((block) => block.isEnabled)
    .map((block) => {
      const variant =
        locale === "en" ? block : block.translations.find((item) => item.locale === locale);
      return {
        id: block.sourceBlockId,
        type: block.type,
        content: variant
          ? pageBlockContentSchema.parse({
              type: block.type,
              schemaVersion: variant.schemaVersion,
              data: variant.data,
            })
          : null,
      };
    });
  return { page, blocks };
}
async function lockPage(tx: Prisma.TransactionClient, pageId: string) {
  const rows = await tx.$queryRaw<
    Array<{ id: string }>
  >`SELECT id FROM pages WHERE id = ${pageId}::uuid FOR UPDATE`;
  if (!rows.length) unavailable();
}
export class RevisionPreviewService {
  constructor(private readonly db: PrismaClient) {}
  async issue(pageId: string, input: unknown) {
    const parsed = previewIssueSchema.safeParse(input);
    if (!parsed.success) return invalid();
    const { revisionId, expectedVersion, locale, ttlSeconds } = parsed.data;
    return this.db.$transaction(async (tx) => {
      await lockPage(tx, pageId);
      const row = await tx.pageRevision.findFirst({
        where: {
          id: revisionId,
          pageId,
          legacyBaseline: false,
          archivedAt: null,
          state: { not: "PUBLISHED" },
        },
      });
      if (!row || row.lockVersion !== expectedVersion) return conflict();
      selectPreviewContent(normalizeRevisionSnapshot(pageId, row.snapshot), locale);
      const now = new Date();
      // Prune invalid grants on issuance; limit active grants per working revision.
      await tx.pagePreviewToken.deleteMany({
        where: {
          revisionId,
          OR: [
            { expiresAt: { lte: now } },
            { revokedAt: { not: null } },
            { revisionVersion: { not: expectedVersion } },
          ],
        },
      });
      if ((await tx.pagePreviewToken.count({ where: { revisionId } })) >= 10)
        throw new AppError("Preview token limit reached", 409, "REVISION_CONFLICT");
      const token = randomBytes(32).toString("base64url");
      const expiresAt = new Date(now.getTime() + ttlSeconds * 1000);
      const grant = await tx.pagePreviewToken.create({
        data: {
          revisionId,
          revisionVersion: expectedVersion,
          locale,
          tokenHash: digestPreviewToken(token),
          createdAt: now,
          expiresAt,
        },
      });
      return { id: grant.id, token, locale, expiresAt: expiresAt.toISOString() };
    });
  }
  async revoke(pageId: string, tokenId: string): Promise<void> {
    await this.db.$transaction(async (tx) => {
      await lockPage(tx, pageId);
      const grant = await tx.pagePreviewToken.findFirst({
        where: { id: tokenId, revision: { pageId } },
      });
      if (!grant) return unavailable();
      if (!grant.revokedAt)
        await tx.pagePreviewToken.update({
          where: { id: tokenId },
          data: { revokedAt: new Date() },
        });
    });
  }
  async resolve(input: unknown) {
    const parsed = previewResolveSchema.safeParse(input);
    if (!parsed.success) return invalid();
    const { token, locale } = parsed.data;
    // A single consistent database snapshot; no mutation of live content or revision state.
    return this.db.$transaction(
      async (tx) => {
        const grant = await tx.pagePreviewToken.findUnique({
          where: { tokenHash: digestPreviewToken(token) },
          include: { revision: true },
        });
        if (!grant || grant.revokedAt || grant.expiresAt <= new Date() || grant.locale !== locale)
          return unavailable();
        const row = grant.revision;
        if (
          row.legacyBaseline ||
          row.archivedAt ||
          row.state === "PUBLISHED" ||
          row.lockVersion !== grant.revisionVersion
        )
          return unavailable();
        const content = selectPreviewContent(
          normalizeRevisionSnapshot(row.pageId, row.snapshot),
          locale,
        );
        return revisionPreviewSchema.parse({
          revisionId: row.id,
          number: row.number,
          lockVersion: row.lockVersion,
          locale,
          expiresAt: grant.expiresAt.toISOString(),
          ...content,
        });
      },
      { isolationLevel: "RepeatableRead" },
    );
  }
}
