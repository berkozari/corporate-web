import {
  pageIdSchema,
  updatePageSeoSchema,
  type UpdatePageSeoInput,
  type PublishedPageData,
} from "@corporate-web/contracts";
import { AppError } from "../../utils/app-error.js";
import type { PageRecord, DraftWriteResult } from "./page-repository.js";
import type { PrismaClient } from "../../generated/prisma/client.js";

export interface PageSeoRepository {
  updateDraftSeo(
    id: string,
    input: UpdatePageSeoInput,
    actorId: string,
  ): Promise<DraftWriteResult<PageRecord>>;
}

export class PrismaPageSeoRepository implements PageSeoRepository {
  constructor(private readonly db: PrismaClient) {}

  async updateDraftSeo(
    id: string,
    input: UpdatePageSeoInput,
    actorId: string,
  ): Promise<DraftWriteResult<PageRecord>> {
    const rows = await this.db.page.updateManyAndReturn({
      where: { id, status: "DRAFT" },
      data: {
        ...(input.seoTitle !== undefined ? { seoTitle: input.seoTitle } : {}),
        ...(input.seoDescription !== undefined ? { seoDescription: input.seoDescription } : {}),
        updatedById: actorId,
      },
    });
    if (rows[0]) return { kind: "updated", value: rows[0] };
    const existing = await this.db.page.findUnique({ where: { id }, select: { id: true } });
    return existing ? { kind: "conflict" } : { kind: "missing" };
  }
}

export class PageSeoService {
  constructor(private readonly repository: PageSeoRepository) {}

  async update(id: string, input: unknown, actorId: string): Promise<PageRecord> {
    const parsed = updatePageSeoSchema.safeParse(input);
    if (
      !pageIdSchema.safeParse(id).success ||
      !pageIdSchema.safeParse(actorId).success ||
      !parsed.success
    ) {
      throw new AppError("Invalid SEO metadata", 400, "VALIDATION_ERROR");
    }
    const result = await this.repository.updateDraftSeo(id, parsed.data, actorId);
    if (result.kind === "missing") throw new AppError("Page not found", 404, "NOT_FOUND");
    if (result.kind === "conflict")
      throw new AppError("Only draft pages can be edited", 409, "PAGE_STATE_CONFLICT");
    return result.value;
  }
}

// These are plain text values, not HTML. Rendering must escape them.
function normalizeText(value: string): string {
  return Array.from(value, (character) => {
    const code = character.charCodeAt(0);
    return code <= 31 || (code >= 127 && code <= 159) ? " " : character;
  })
    .join("")
    .replace(/\s+/gu, " ")
    .trim();
}

function excerpt(value: string): string | null {
  const normalized = normalizeText(value);
  if (!normalized) return null;
  let output = "";
  for (const character of normalized) {
    if (output.length + character.length > 160) break;
    output += character;
  }
  return output.trimEnd();
}

export function resolvePageSeo(
  page: Pick<PublishedPageData, "title" | "body" | "seoTitle" | "seoDescription">,
): { title: string; description: string | null } {
  return {
    title: normalizeText(page.seoTitle ?? "") || normalizeText(page.title) || page.title.trim(),
    description: normalizeText(page.seoDescription ?? "") || excerpt(page.body),
  };
}
