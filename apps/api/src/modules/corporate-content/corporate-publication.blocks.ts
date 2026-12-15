import { randomUUID } from "node:crypto";
import {
  getBlockMediaIds,
  isPageBlockReady,
  pageBlockContentSchema,
  type CorporateEditorialKind,
  type PageBlockContent,
  type RevisionSnapshot,
} from "@corporate-web/contracts";
import { AppError } from "../../utils/app-error.js";
import { blockMediaOwnerKey, translatedBlockMediaOwnerKey } from "../page-builder/block-media.js";

export type CorporateFields = Partial<
  Record<
    | "title"
    | "summary"
    | "body"
    | "problem"
    | "solution"
    | "outcome"
    | "name"
    | "role"
    | "bio"
    | "question"
    | "answer"
    | "authorName"
    | "authorRole"
    | "quote"
    | "description",
    string
  >
>;
export type CorporateSource = CorporateFields & {
  id: string;
  position: number;
  isVisible: boolean;
  isFeatured: boolean;
  translations: CorporateFields[];
};
function unready(): never {
  throw new AppError(
    "Selected corporate content requires complete EN/TR fields",
    409,
    "CORPORATE_CONTENT_NOT_READY",
  );
}
function required(value: string | undefined): string {
  if (!value?.trim()) return unready();
  return value;
}
function checked(type: PageBlockContent["type"], data: unknown): PageBlockContent {
  const result = pageBlockContentSchema.safeParse({ type, schemaVersion: 1, data });
  if (!result.success)
    throw new AppError(
      "Corporate content exceeds page block limits or contains invalid text",
      409,
      "CORPORATE_BLOCK_INVALID",
    );
  if (!isPageBlockReady(result.data)) return unready();
  return result.data;
}
function variant(
  kind: CorporateEditorialKind,
  row: CorporateFields,
  common: CorporateFields,
  tr: boolean,
) {
  const sections: { kind: "HEADING_2" | "HEADING_3" | "PARAGRAPH"; text: string }[] = [];
  let title: string;
  const heading = (text: string) => sections.push({ kind: "HEADING_3", text });
  const paragraph = (text?: string) => {
    if (text?.trim()) sections.push({ kind: "PARAGRAPH", text });
  };
  switch (kind) {
    case "services":
    case "projects":
      title = required(row.title);
      if (!row.summary?.trim() && !row.body?.trim()) return unready();
      paragraph(row.summary);
      paragraph(row.body);
      break;
    case "case-studies":
      title = required(row.title);
      heading("Problem");
      paragraph(required(row.problem));
      heading(tr ? "Çözüm" : "Solution");
      paragraph(required(row.solution));
      heading(tr ? "Sonuç" : "Outcome");
      paragraph(required(row.outcome));
      break;
    case "team-members":
      title = required(common.name);
      paragraph(required(row.role));
      paragraph(row.bio);
      break;
    case "faqs":
      title = required(row.question);
      return {
        title,
        content: checked("FAQ", {
          title: tr ? "Sık Sorulan Sorular" : "Frequently Asked Questions",
          items: [{ question: title, answer: required(row.answer) }],
        }),
      };
    case "testimonials":
      title = required(common.authorName);
      paragraph(row.authorRole);
      paragraph(required(row.quote));
      break;
    case "clients":
      title = required(row.name);
      paragraph(row.description);
      break;
  }
  sections.unshift({ kind: "HEADING_2", text: title });
  return { title, content: checked("RICH_TEXT", { sections }) };
}
export function appendCorporateBlocks(
  pageId: string,
  snapshot: RevisionSnapshot,
  kind: CorporateEditorialKind,
  sources: { row: CorporateSource; mediaId: string | null }[],
): RevisionSnapshot {
  const blocks = [...snapshot.blocks];
  const mediaReferences = [...snapshot.mediaReferences];
  function add(en: PageBlockContent, tr: PageBlockContent) {
    if (en.type !== tr.type || blocks.length >= 100)
      throw new AppError("Page block limit exceeded", 409, "CORPORATE_BLOCK_LIMIT");
    const sourceBlockId = randomUUID();
    blocks.push({
      sourceBlockId,
      type: en.type,
      schemaVersion: 1,
      position: blocks.length,
      isEnabled: true,
      data: en.data,
      translations: [{ locale: "tr", schemaVersion: 1, data: tr.data }],
    });
    for (const mediaAssetId of getBlockMediaIds(en))
      mediaReferences.push({ ownerKey: blockMediaOwnerKey(pageId, sourceBlockId), mediaAssetId });
    for (const mediaAssetId of getBlockMediaIds(tr))
      mediaReferences.push({
        ownerKey: translatedBlockMediaOwnerKey(pageId, sourceBlockId, "tr"),
        mediaAssetId,
      });
  }
  for (const { row, mediaId } of sources) {
    const translation = row.translations[0];
    if (!row.isVisible || row.translations.length !== 1 || !translation) return unready();
    const en = variant(kind, row, row, false),
      tr = variant(kind, translation, row, true);
    add(en.content, tr.content);
    if (mediaId)
      add(
        checked("IMAGE", { mediaId, altText: en.title, caption: "" }),
        checked("IMAGE", { mediaId, altText: tr.title, caption: "" }),
      );
  }
  return { ...snapshot, blocks, mediaReferences };
}
