import { createHash } from "node:crypto";
import {
  getBlockMediaIds,
  isPageBlockReady,
  pageBlockContentSchema,
  revisionSnapshotSchema,
  type RevisionSnapshot,
} from "@corporate-web/contracts";
import { AppError } from "../../utils/app-error.js";
import { blockMediaOwnerKey, translatedBlockMediaOwnerKey } from "../page-builder/block-media.js";
import { pageMediaKeys } from "../pages/page-media.policy.js";

export const MAX_REVISION_BYTES = 512 * 1024;
function invalid(): never {
  throw new AppError("Invalid revision snapshot or media references", 400, "VALIDATION_ERROR");
}
function refKey(ref: RevisionSnapshot["mediaReferences"][number]): string {
  return `${ref.ownerKey}/${ref.mediaAssetId}`;
}
// Caller must not trust client-supplied owner keys. Recompute all block references.
export function normalizeRevisionSnapshot(pageId: string, input: unknown): RevisionSnapshot {
  const parsed = revisionSnapshotSchema.safeParse(input);
  if (!parsed.success) return invalid();
  const snapshot = parsed.data;
  const expected: RevisionSnapshot["mediaReferences"] = [];
  const slots = Object.values(pageMediaKeys(pageId));
  for (const ownerKey of slots) {
    const refs = snapshot.mediaReferences.filter((ref) => ref.ownerKey === ownerKey);
    if (refs.length > 1) return invalid();
    expected.push(...refs);
  }
  snapshot.blocks.sort((a, b) => a.position - b.position);
  if (new Set(snapshot.blocks.map((block) => block.sourceBlockId)).size !== snapshot.blocks.length)
    return invalid();
  for (const [index, block] of snapshot.blocks.entries()) {
    if (block.position !== index) return invalid();
    const content = pageBlockContentSchema.safeParse({
      type: block.type,
      schemaVersion: block.schemaVersion,
      data: block.data,
    });
    if (!content.success) return invalid();
    block.data = content.data.data;
    for (const mediaAssetId of getBlockMediaIds(content.data)) {
      expected.push({ ownerKey: blockMediaOwnerKey(pageId, block.sourceBlockId), mediaAssetId });
    }
    for (const translation of block.translations) {
      const translated = pageBlockContentSchema.safeParse({
        type: block.type,
        schemaVersion: translation.schemaVersion,
        data: translation.data,
      });
      if (!translated.success) return invalid();
      translation.data = translated.data.data;
      for (const mediaAssetId of getBlockMediaIds(translated.data)) {
        expected.push({
          ownerKey: translatedBlockMediaOwnerKey(pageId, block.sourceBlockId, "tr"),
          mediaAssetId,
        });
      }
    }
  }
  const actualKeys = snapshot.mediaReferences.map(refKey).sort();
  const expectedKeys = expected.map(refKey).sort();
  if (
    actualKeys.length !== expectedKeys.length ||
    actualKeys.some((key, index) => key !== expectedKeys[index])
  )
    return invalid();
  snapshot.mediaReferences = expected.sort((a, b) => refKey(a).localeCompare(refKey(b), "en"));
  if (Buffer.byteLength(JSON.stringify(snapshot), "utf8") > MAX_REVISION_BYTES) {
    throw new AppError("Revision snapshot exceeds the 512 KiB budget", 413, "PAYLOAD_TOO_LARGE");
  }
  return snapshot;
}

export function assertRevisionReady(snapshot: RevisionSnapshot): void {
  const notReady = () =>
    new AppError(
      "Both languages and all enabled blocks must be complete before review or approval",
      409,
      "PAGE_TRANSLATION_NOT_READY",
    );
  if (!snapshot.translations.some((row) => row.locale === "tr")) throw notReady();
  for (const block of snapshot.blocks) {
    if (!block.isEnabled) continue;
    const translation = block.translations[0];
    if (!translation) throw notReady();
    for (const variant of [block, translation]) {
      const content = pageBlockContentSchema.safeParse({
        type: block.type,
        schemaVersion: variant.schemaVersion,
        data: variant.data,
      });
      if (!content.success || !isPageBlockReady(content.data)) throw notReady();
    }
  }
}
// Stable across PostgreSQL JSONB key ordering; used to detect legacy source divergence at cutover.
function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join(",")}]`;
  if (value !== null && typeof value === "object") {
    const object = value as Record<string, unknown>;
    return `{${Object.keys(object)
      .sort()
      .map((key) => `${JSON.stringify(key)}:${canonical(object[key])}`)
      .join(",")}}`;
  }
  return JSON.stringify(value) ?? "null";
}
export function legacySnapshotHash(
  snapshot: RevisionSnapshot,
  status: string,
  publishedAt: Date | null,
): string {
  return createHash("sha256")
    .update(canonical({ snapshot, status, publishedAt: publishedAt?.toISOString() ?? null }))
    .digest("hex");
}
