import {
  getBlockMediaIds,
  pageBlockContentSchema,
  revisionSnapshotSchema,
  revisionScheduleSchema,
  type RevisionSnapshot,
  type PageMediaData,
} from "@corporate-web/contracts";

const owner = (pageId: string) => `page:${pageId.toLowerCase()}`;
export function revisionMedia(pageId: string, snapshot: RevisionSnapshot): PageMediaData {
  const lookup = (slot: string) =>
    snapshot.mediaReferences.find((ref) => ref.ownerKey === `${owner(pageId)}:${slot}`)
      ?.mediaAssetId ?? null;
  return { coverMediaId: lookup("cover"), ogMediaId: lookup("og") };
}
export function prepareRevisionSnapshot(
  pageId: string,
  input: RevisionSnapshot,
  blocksText: string,
  media: PageMediaData,
): RevisionSnapshot {
  const parsed = revisionSnapshotSchema.parse({
    ...input,
    blocks: JSON.parse(blocksText) as unknown,
    mediaReferences: [],
  });
  const refs: RevisionSnapshot["mediaReferences"] = [];
  if (media.coverMediaId)
    refs.push({ ownerKey: `${owner(pageId)}:cover`, mediaAssetId: media.coverMediaId });
  if (media.ogMediaId)
    refs.push({ ownerKey: `${owner(pageId)}:og`, mediaAssetId: media.ogMediaId });
  const ids = new Set<string>();
  const blocks = parsed.blocks.map((block, position) => {
    if (ids.has(block.sourceBlockId)) throw new Error("Duplicate block identifier");
    ids.add(block.sourceBlockId);
    const key = `${owner(pageId)}:block:${block.sourceBlockId}`;
    const content = pageBlockContentSchema.parse({
      type: block.type,
      schemaVersion: block.schemaVersion,
      data: block.data,
    });
    for (const mediaAssetId of getBlockMediaIds(content))
      refs.push({ ownerKey: key, mediaAssetId });
    const translations = block.translations.map((translation) => {
      const translated = pageBlockContentSchema.parse({
        type: block.type,
        schemaVersion: translation.schemaVersion,
        data: translation.data,
      });
      for (const mediaAssetId of getBlockMediaIds(translated))
        refs.push({ ownerKey: `${key}:locale:tr`, mediaAssetId });
      return { ...translation, data: translated.data };
    });
    return { ...block, position, data: content.data, translations };
  });
  const snapshot = revisionSnapshotSchema.parse({ ...parsed, blocks, mediaReferences: refs });
  if (new TextEncoder().encode(JSON.stringify(snapshot)).length > 512 * 1024)
    throw new Error("Snapshot exceeds 512 KiB");
  return snapshot;
}
export function scheduleUtc(value: string, now = Date.now()): string {
  // Require an explicit offset, not the browser's local zone or a DST guess.
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:Z|[+-]\d{2}:\d{2})$/.test(value))
    throw new Error("Use an ISO timestamp with timezone");
  const time = Date.parse(revisionScheduleSchema.shape.scheduledAt.parse(value));
  if (!Number.isFinite(time) || time < now + 1000 || time > now + 365 * 86400000)
    throw new Error("Schedule must be in the future and within 365 days");
  return new Date(time).toISOString();
}
