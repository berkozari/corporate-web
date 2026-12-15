import { corporateImportSchema, type CorporateImport } from "@corporate-web/contracts";
import type { Prisma, PrismaClient } from "../../generated/prisma/client.js";
import { AppError } from "../../utils/app-error.js";
import { RevisionService } from "../publishing/revision.service.js";
import { appendCorporateBlocks, type CorporateSource } from "./corporate-publication.blocks.js";
import { serviceMediaKey } from "./service.repository.js";
import { projectMediaKey } from "./project.repository.js";
import { caseStudyMediaKey } from "./case-study.repository.js";
import { teamMemberMediaKey } from "./team-member.repository.js";
import { clientMediaKey } from "./client.repository.js";

async function load(
  tx: Prisma.TransactionClient,
  input: CorporateImport,
): Promise<CorporateSource[]> {
  const where = { id: { in: input.ids.map((id) => id.toLowerCase()) } };
  const query = {
    where,
    include: { translations: { where: { locale: "tr" } } },
    orderBy: [{ position: "asc" as const }, { id: "asc" as const }],
  };
  switch (input.kind) {
    case "services":
      return tx.service.findMany(query);
    case "projects":
      return tx.project.findMany(query);
    case "case-studies":
      return tx.caseStudy.findMany(query);
    case "team-members":
      return tx.teamMember.findMany(query);
    case "faqs":
      return tx.faq.findMany(query);
    case "testimonials":
      return tx.testimonial.findMany(query);
    case "clients":
      return tx.client.findMany(query);
  }
}
function owner(kind: CorporateImport["kind"], id: string): string | null {
  switch (kind) {
    case "services":
      return serviceMediaKey(id);
    case "projects":
      return projectMediaKey(id);
    case "case-studies":
      return caseStudyMediaKey(id);
    case "team-members":
      return teamMemberMediaKey(id);
    case "clients":
      return clientMediaKey(id);
    default:
      return null;
  }
}
export async function importCorporateContent(db: PrismaClient, pageId: string, raw: unknown) {
  const input = corporateImportSchema.parse(raw);
  const revisions = new RevisionService(db);
  const current = await revisions.get(pageId);
  if (
    current.id !== input.revisionId ||
    current.lockVersion !== input.expectedVersion ||
    current.state !== "DRAFT"
  )
    throw new AppError("Revision state or version changed", 409, "REVISION_CONFLICT");
  // Source rows, translations and media references are captured at one consistent database snapshot.
  const sources = await db.$transaction(
    async (tx) => {
      const rows = await load(tx, input);
      if (rows.length !== input.ids.length)
        throw new AppError("Selected corporate record not found", 404, "NOT_FOUND");
      if (rows.some((row) => !row.isVisible || (input.featuredOnly && !row.isFeatured)))
        throw new AppError(
          "Selected record is no longer eligible for import",
          409,
          "CORPORATE_CONTENT_NOT_READY",
        );
      const result: { row: CorporateSource; mediaId: string | null }[] = [];
      for (const row of rows) {
        const key = owner(input.kind, row.id);
        const refs = key
          ? await tx.mediaReference.findMany({
              where: { ownerKey: key },
              select: { mediaAssetId: true },
              take: 2,
            })
          : [];
        if (refs.length > 1)
          throw new AppError("Ambiguous corporate media reference", 409, "MEDIA_STATE_CONFLICT");
        result.push({ row, mediaId: refs[0]?.mediaAssetId ?? null });
      }
      return result;
    },
    { isolationLevel: "RepeatableRead" },
  );
  const snapshot = appendCorporateBlocks(pageId, current.snapshot, input.kind, sources);
  // replace rechecks state/version under the page lock and locks and validates all pinned images.
  // No source writes; a concurrent corporate edit after capture is intentionally a future revision.
  return revisions.replace(pageId, {
    revisionId: input.revisionId,
    expectedVersion: input.expectedVersion,
    snapshot,
  });
}
