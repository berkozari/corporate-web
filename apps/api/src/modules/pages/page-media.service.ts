import { lockBlockMedia } from "../page-builder/block-media.js";
import { pageIdSchema, updatePageMediaSchema, type PageMediaData } from "@corporate-web/contracts";
import type { Prisma, PrismaClient } from "../../generated/prisma/client.js";
import { AppError } from "../../utils/app-error.js";
import { attachMediaReference, detachMediaReference } from "../media/media-deletion.js";

import { mergePageMedia, pageMediaKeys } from "./page-media.policy.js";
export { pageMediaKeys } from "./page-media.policy.js";
const slots = ["coverMediaId", "ogMediaId"] as const;
function invalid(): AppError {
  return new AppError("Invalid page media input", 400, "VALIDATION_ERROR");
}
function missing(): AppError {
  return new AppError("Page not found", 404, "NOT_FOUND");
}
function conflict(): AppError {
  return new AppError("Only draft pages can be edited", 409, "PAGE_STATE_CONFLICT");
}
export async function lockPageForMedia(tx: Prisma.TransactionClient, id: string) {
  await tx.$queryRaw`SELECT id FROM pages WHERE id = ${id}::uuid FOR UPDATE`;
  return tx.page.findUnique({ where: { id }, select: { id: true, status: true } });
}
async function readSlots(tx: Prisma.TransactionClient, id: string): Promise<PageMediaData> {
  const keys = pageMediaKeys(id);
  const rows = await tx.mediaReference.findMany({
    where: { ownerKey: { in: Object.values(keys) } },
    select: { ownerKey: true, mediaAssetId: true },
  });
  const data: PageMediaData = { coverMediaId: null, ogMediaId: null };
  for (const slot of slots) {
    const matches = rows.filter((row) => row.ownerKey === keys[slot]);
    if (matches.length > 1) throw new Error("Duplicate page media references");
    data[slot] = matches[0]?.mediaAssetId ?? null;
  }
  return data;
}
async function lockMedia(tx: Prisma.TransactionClient, ids: Array<string | null>): Promise<void> {
  for (const id of [...new Set(ids.filter((value): value is string => value !== null))].sort()) {
    await tx.$queryRaw`SELECT id FROM media_assets WHERE id = ${id}::uuid FOR UPDATE`;
  }
}
// Caller must hold the page row lock. Acquire all media locks in UUID order.
async function replaceSlots(
  tx: Prisma.TransactionClient,
  id: string,
  current: PageMediaData,
  next: PageMediaData,
): Promise<void> {
  const keys = pageMediaKeys(id);
  await lockMedia(tx, [...Object.values(current), ...Object.values(next)]);
  for (const mediaId of new Set(Object.values(next))) {
    if (mediaId === null) continue;
    const media = await tx.mediaAsset.findUnique({
      where: { id: mediaId },
      select: { status: true, kind: true },
    });
    if (!media) throw new AppError("Media asset not found", 404, "NOT_FOUND");
    if (media.status !== "READY" || media.kind !== "IMAGE")
      throw new AppError("Only ready images can be selected", 409, "MEDIA_STATE_CONFLICT");
  }
  for (const slot of slots) {
    const before = current[slot];
    const after = next[slot];
    if (before === after) continue;
    if (before !== null) await detachMediaReference(tx, before, keys[slot]);
    if (after !== null) await attachMediaReference(tx, after, keys[slot]);
  }
}
export async function detachPageMedia(tx: Prisma.TransactionClient, id: string): Promise<void> {
  // Hold the parent page lock. Acquire the combined set in one order before any detach.
  const current = await readSlots(tx, id);
  const where = {
    OR: [
      { ownerKey: { startsWith: `page:${id.toLowerCase()}:block:` } },
      { ownerKey: { startsWith: `page:${id.toLowerCase()}:revision:` } },
    ],
  };
  const blocks = await tx.mediaReference.findMany({ where, select: { mediaAssetId: true } });
  await lockBlockMedia(tx, [
    ...Object.values(current).filter((value): value is string => value !== null),
    ...blocks.map((row) => row.mediaAssetId),
  ]);
  await replaceSlots(tx, id, current, { coverMediaId: null, ogMediaId: null });
  await tx.mediaReference.deleteMany({ where });
}
export class PageMediaService {
  constructor(private readonly db: PrismaClient) {}
  async get(id: string): Promise<PageMediaData> {
    if (!pageIdSchema.safeParse(id).success) throw invalid();
    return this.db.$transaction(
      async (tx) => {
        if (!(await tx.page.findUnique({ where: { id }, select: { id: true } }))) throw missing();
        return readSlots(tx, id);
      },
      { isolationLevel: "RepeatableRead" },
    );
  }
  async update(id: string, input: unknown, actorId: string): Promise<PageMediaData> {
    const parsed = updatePageMediaSchema.safeParse(input);
    if (
      !pageIdSchema.safeParse(id).success ||
      !pageIdSchema.safeParse(actorId).success ||
      !parsed.success
    )
      throw invalid();
    return this.db.$transaction(
      async (tx) => {
        const page = await lockPageForMedia(tx, id);
        if (!page) throw missing();
        if (page.status !== "DRAFT") throw conflict();
        const current = await readSlots(tx, id);
        const next = mergePageMedia(current, parsed.data);
        await replaceSlots(tx, id, current, next);
        await tx.page.update({ where: { id }, data: { updatedById: actorId } });
        return next;
      },
      { isolationLevel: "ReadCommitted" },
    );
  }
}
