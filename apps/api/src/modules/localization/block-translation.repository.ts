import {
  blockTranslationSchema,
  pageBlockContentSchema,
  type PageBlockContent,
  type BlockTranslationData,
} from "@corporate-web/contracts";
import type {
  Prisma,
  PrismaClient,
  PageBlock,
  PageBlockTranslation,
} from "../../generated/prisma/client.js";
import { AppError } from "../../utils/app-error.js";
import { replaceBlockMedia } from "../page-builder/block-media.js";

function missing(): never {
  throw new AppError("Page, block or translation not found", 404, "NOT_FOUND");
}

function serialize(block: PageBlock, row: PageBlockTranslation): BlockTranslationData {
  if (row.schemaVersion !== block.schemaVersion) {
    throw new AppError("Block translation version mismatch", 409, "BLOCK_TYPE_CONFLICT");
  }

  return blockTranslationSchema.parse({
    blockId: row.blockId,
    locale: row.locale,
    content: {
      type: block.type,
      schemaVersion: row.schemaVersion,
      data: row.data,
    },
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  });
}

export class BlockTranslationRepository {
  constructor(private readonly db: PrismaClient) {}

  async list(pageId: string): Promise<BlockTranslationData[]> {
    return this.db.$transaction(
      async (tx) => {
        const page = await tx.page.findUnique({
          where: { id: pageId },
          select: { id: true },
        });

        if (!page) missing();

        const blocks = await tx.pageBlock.findMany({
          where: { pageId },
          orderBy: { position: "asc" },
          include: {
            translations: {
              where: { locale: "tr" },
            },
          },
        });

        return blocks.flatMap((block) => block.translations.map((row) => serialize(block, row)));
      },
      {
        isolationLevel: "RepeatableRead",
      },
    );
  }

  async detail(pageId: string, blockId: string): Promise<BlockTranslationData> {
    const block = await this.db.pageBlock.findFirst({
      where: { id: blockId, pageId },
      include: {
        translations: {
          where: { locale: "tr" },
        },
      },
    });

    const row = block?.translations[0];

    if (!block || !row) missing();

    return serialize(block, row);
  }

  private async write<T>(
    pageId: string,
    blockId: string,
    actorId: string,
    action: (tx: Prisma.TransactionClient, block: PageBlock) => Promise<T>,
  ): Promise<T> {
    return this.db.$transaction(
      async (tx) => {
        await tx.$queryRaw`
        SELECT id FROM pages
        WHERE id = ${pageId}::uuid
        FOR UPDATE
      `;

        const page = await tx.page.findUnique({
          where: { id: pageId },
          select: { status: true },
        });

        if (!page) missing();

        if (page.status !== "DRAFT") {
          throw new AppError("Only draft pages can be changed", 409, "PAGE_STATE_CONFLICT");
        }

        const block = await tx.pageBlock.findFirst({
          where: { id: blockId, pageId },
        });

        if (!block) missing();

        const result = await action(tx, block);

        await tx.page.update({
          where: { id: pageId },
          data: {
            updatedById: actorId,
            updatedAt: new Date(),
          },
        });

        return result;
      },
      {
        isolationLevel: "ReadCommitted",
        maxWait: 5000,
        timeout: 15000,
      },
    );
  }

  async save(
    pageId: string,
    blockId: string,
    input: PageBlockContent,
    actorId: string,
    mode: "create" | "replace",
  ): Promise<BlockTranslationData> {
    const content = pageBlockContentSchema.parse(input);

    return this.write(pageId, blockId, actorId, async (tx, block) => {
      if (content.type !== block.type || content.schemaVersion !== block.schemaVersion) {
        throw new AppError(
          "Block type and version must match the original",
          409,
          "BLOCK_TYPE_CONFLICT",
        );
      }

      const where = {
        blockId_locale: {
          blockId,
          locale: "tr",
        },
      };

      const existing = await tx.pageBlockTranslation.findUnique({
        where,
      });

      if (mode === "create" && existing) {
        throw new AppError("Block translation already exists", 409, "TRANSLATION_EXISTS");
      }

      if (mode === "replace" && !existing) missing();

      await replaceBlockMedia(tx, pageId, blockId, content, "tr");

      const values = {
        schemaVersion: content.schemaVersion,
        data: content.data,
      };

      const row =
        mode === "create"
          ? await tx.pageBlockTranslation.create({
              data: {
                blockId,
                locale: "tr",
                ...values,
              },
            })
          : await tx.pageBlockTranslation.update({
              where,
              data: values,
            });

      return serialize(block, row);
    });
  }

  async remove(pageId: string, blockId: string, actorId: string): Promise<void> {
    await this.write(pageId, blockId, actorId, async (tx) => {
      const deleted = await tx.pageBlockTranslation.deleteMany({
        where: {
          blockId,
          locale: "tr",
        },
      });

      if (deleted.count !== 1) missing();

      await replaceBlockMedia(tx, pageId, blockId, null, "tr");
    });
  }
}
