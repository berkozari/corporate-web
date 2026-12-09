import { replaceBlockMedia, detachAllBlockMedia } from "./block-media.js";
import type { PageBlockContent, ReorderPageBlocksInput } from "@corporate-web/contracts";
import type { Prisma, PrismaClient } from "../../generated/prisma/client.js";
import { MAX_BLOCKS_PER_PAGE, canWritePageBlocks } from "./block-domain.js";
import type {
  BlockPatch,
  BlockRecord,
  BlockRepository,
  BlockWriteResult,
} from "./block-repository.js";

async function compactPositions(tx: Prisma.TransactionClient, pageId: string): Promise<number> {
  const rows = await tx.pageBlock.findMany({
    where: { pageId },
    select: { id: true, position: true },
    orderBy: { position: "asc" },
    take: MAX_BLOCKS_PER_PAGE + 1,
  });
  if (rows.length > MAX_BLOCKS_PER_PAGE) throw new Error("Page block count invariant violated");
  // Sorted distinct nonnegative positions are >= their indices. Moving them
  // down in ascending order cannot collide with an unprocessed row.
  for (const [position, row] of rows.entries()) {
    if (row.position !== position)
      await tx.pageBlock.update({ where: { id: row.id }, data: { position } });
  }
  return rows.length;
}

export class PrismaBlockRepository implements BlockRepository {
  constructor(private readonly db: PrismaClient) {}

  async findAll(pageId: string): Promise<BlockRecord[] | null> {
    return this.db.$transaction(
      async (tx) => {
        if (!(await tx.page.findUnique({ where: { id: pageId }, select: { id: true } })))
          return null;
        const rows = await tx.pageBlock.findMany({
          where: { pageId },
          orderBy: { position: "asc" },
          take: MAX_BLOCKS_PER_PAGE + 1,
        });
        if (rows.length > MAX_BLOCKS_PER_PAGE)
          throw new Error("Page block count invariant violated");
        return rows;
      },
      { isolationLevel: "RepeatableRead" },
    );
  }

  async findById(pageId: string, blockId: string): Promise<BlockRecord | null> {
    return this.db.pageBlock.findFirst({ where: { pageId, id: blockId } });
  }

  private async write<T>(
    pageId: string,
    actorId: string,
    operation: (tx: Prisma.TransactionClient) => Promise<BlockWriteResult<T>>,
  ): Promise<BlockWriteResult<T>> {
    return this.db.$transaction(
      async (tx): Promise<BlockWriteResult<T>> => {
        await tx.$queryRaw`SELECT id FROM pages WHERE id = ${pageId}::uuid FOR UPDATE`;
        const page = await tx.page.findUnique({ where: { id: pageId }, select: { status: true } });
        if (!page) return { kind: "missing-page" };
        if (!canWritePageBlocks(page.status)) return { kind: "state-conflict" };
        const result = await operation(tx);
        if (result.kind === "ok")
          await tx.page.update({ where: { id: pageId }, data: { updatedById: actorId } });
        return result;
      },
      { isolationLevel: "ReadCommitted", maxWait: 5000, timeout: 15000 },
    );
  }

  async append(
    pageId: string,
    content: PageBlockContent,
    actorId: string,
  ): Promise<BlockWriteResult<BlockRecord>> {
    return this.write<BlockRecord>(pageId, actorId, async (tx) => {
      if ((await tx.pageBlock.count({ where: { pageId } })) >= MAX_BLOCKS_PER_PAGE)
        return { kind: "limit" };
      const position = await compactPositions(tx, pageId);
      const row = await tx.pageBlock.create({
        data: {
          pageId,
          type: content.type,
          schemaVersion: content.schemaVersion,
          data: content.data,
          position,
        },
      });
      await replaceBlockMedia(tx, pageId, row.id, content);
      return { kind: "ok", value: row };
    });
  }

  async updateDraft(
    pageId: string,
    blockId: string,
    patch: BlockPatch,
    actorId: string,
  ): Promise<BlockWriteResult<BlockRecord>> {
    return this.write<BlockRecord>(pageId, actorId, async (tx) => {
      const current = await tx.pageBlock.findFirst({ where: { pageId, id: blockId } });
      if (!current) return { kind: "missing-block" };
      if (
        patch.content &&
        (patch.content.type !== current.type ||
          patch.content.schemaVersion !== current.schemaVersion)
      )
        return { kind: "type-conflict" };
      if (patch.content) await replaceBlockMedia(tx, pageId, blockId, patch.content);
      const row = await tx.pageBlock.update({
        where: { id: blockId },
        data: {
          ...(patch.content !== undefined ? { data: patch.content.data } : {}),
          ...(patch.isEnabled !== undefined ? { isEnabled: patch.isEnabled } : {}),
        },
      });
      return { kind: "ok", value: row };
    });
  }

  async deleteDraft(
    pageId: string,
    blockId: string,
    actorId: string,
  ): Promise<BlockWriteResult<null>> {
    return this.write<null>(pageId, actorId, async (tx) => {
      const deleted = await tx.pageBlock.deleteMany({ where: { pageId, id: blockId } });
      if (deleted.count !== 1) return { kind: "missing-block" };
      await detachAllBlockMedia(tx, pageId, blockId);
      await compactPositions(tx, pageId);
      return { kind: "ok", value: null };
    });
  }
  async reorderDraft(
    pageId: string,
    input: ReorderPageBlocksInput,
    actorId: string,
  ): Promise<BlockWriteResult<BlockRecord[]>> {
    return this.write<BlockRecord[]>(pageId, actorId, async (tx) => {
      const rows = await tx.pageBlock.findMany({
        where: { pageId },
        orderBy: { position: "asc" },
        take: MAX_BLOCKS_PER_PAGE + 1,
      });
      if (rows.length > MAX_BLOCKS_PER_PAGE) throw new Error("Page block count invariant violated");
      const current = rows.map((row) => row.id);
      if (
        current.length !== input.expectedBlockIds.length ||
        current.some((id, i) => id !== input.expectedBlockIds[i]) ||
        current.length !== input.blockIds.length ||
        new Set(input.blockIds).size !== current.length ||
        input.blockIds.some((id) => !current.includes(id))
      )
        return { kind: "order-conflict" };
      if (rows.every((row, i) => row.position === i && row.id === input.blockIds[i]))
        return { kind: "ok", value: rows };
      const count = await compactPositions(tx, pageId);
      // All existing positions are now in [0, count). Shift into a disjoint range.
      await tx.pageBlock.updateMany({
        where: { pageId },
        data: { position: { increment: count } },
      });
      for (const [position, id] of input.blockIds.entries()) {
        await tx.pageBlock.update({ where: { id }, data: { position } });
      }
      return {
        kind: "ok",
        value: await tx.pageBlock.findMany({ where: { pageId }, orderBy: { position: "asc" } }),
      };
    });
  }
}
