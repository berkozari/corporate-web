import {
  getBlockMediaIds,
  isPageBlockReady,
  pageBlockContentSchema,
} from "@corporate-web/contracts";
import type { Prisma } from "../../generated/prisma/client.js";
import { AppError } from "../../utils/app-error.js";
import { MAX_BLOCKS_PER_PAGE } from "./block-domain.js";
import { assertReadyBlockMedia, blockMediaOwnerKey, lockBlockMedia } from "./block-media.js";

function notReady(): AppError {
  return new AppError(
    "Enabled blocks must be complete and have valid media references before publishing",
    409,
    "PAGE_BLOCK_NOT_READY",
  );
}

// Called inside the same transaction that holds the Page row lock and publishes it.
export async function assertPageBlocksReady(
  tx: Prisma.TransactionClient,
  pageId: string,
): Promise<void> {
  const blocks = await tx.pageBlock.findMany({
    where: { pageId, isEnabled: true },
    orderBy: { position: "asc" },
    take: MAX_BLOCKS_PER_PAGE + 1,
  });
  if (blocks.length > MAX_BLOCKS_PER_PAGE) throw notReady();
  const expected = new Map<string, string[]>();
  for (const block of blocks) {
    const parsed = pageBlockContentSchema.safeParse({
      type: block.type,
      schemaVersion: block.schemaVersion,
      data: block.data,
    });
    if (!parsed.success || !isPageBlockReady(parsed.data)) throw notReady();
    expected.set(blockMediaOwnerKey(pageId, block.id), getBlockMediaIds(parsed.data));
  }
  if (!expected.size) return;
  const references = await tx.mediaReference.findMany({
    where: { ownerKey: { in: [...expected.keys()] } },
    select: { ownerKey: true, mediaAssetId: true },
  });
  for (const [key, ids] of expected) {
    const actual = references.filter((row) => row.ownerKey === key).map((row) => row.mediaAssetId);
    if (actual.length !== ids.length || ids.some((id) => !actual.includes(id))) throw notReady();
  }
  const ids = [...new Set([...expected.values()].flat())];
  await lockBlockMedia(tx, ids);
  try {
    await assertReadyBlockMedia(tx, ids);
  } catch (error) {
    if (error instanceof AppError) throw notReady();
    throw error;
  }
}
