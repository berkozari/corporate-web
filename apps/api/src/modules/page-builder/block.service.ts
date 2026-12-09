import {
  pageBlockContentSchema,
  reorderPageBlocksSchema,
  type PageBlockContent,
} from "@corporate-web/contracts";
import { z } from "zod";
import { AppError } from "../../utils/app-error.js";
import type { BlockRecord, BlockRepository, BlockWriteResult } from "./block-repository.js";

const uuid = z.uuid().transform((value) => value.toLowerCase());
export const updateBlockSchema = z
  .strictObject({ content: pageBlockContentSchema.optional(), isEnabled: z.boolean().optional() })
  .refine((value) => value.content !== undefined || value.isEnabled !== undefined);

function parse<T>(schema: z.ZodType<T>, input: unknown): T {
  const result = schema.safeParse(input);
  if (!result.success) throw new AppError("Invalid page block input", 400, "VALIDATION_ERROR");
  return result.data;
}
function requireWrite<T>(result: BlockWriteResult<T>): T {
  switch (result.kind) {
    case "ok":
      return result.value;
    case "missing-page":
      throw new AppError("Page not found", 404, "NOT_FOUND");
    case "missing-block":
      throw new AppError("Block not found", 404, "NOT_FOUND");
    case "state-conflict":
      throw new AppError("Only draft pages can be changed", 409, "PAGE_STATE_CONFLICT");
    case "limit":
      throw new AppError("Page block limit reached", 409, "PAGE_BLOCK_LIMIT");
    case "order-conflict":
      throw new AppError("Page block order has changed", 409, "BLOCK_ORDER_CONFLICT");
    case "type-conflict":
      throw new AppError("Block type and schema version cannot change", 409, "BLOCK_TYPE_CONFLICT");
  }
}
export type ValidatedBlock = Omit<BlockRecord, "type" | "schemaVersion" | "data"> &
  PageBlockContent;
function validated(row: BlockRecord): ValidatedBlock {
  const result = pageBlockContentSchema.safeParse({
    type: row.type,
    schemaVersion: row.schemaVersion,
    data: row.data,
  });
  if (!result.success) throw new Error("Invalid persisted page block content");
  return { ...row, ...result.data };
}

// Internal admin service only. No public rendering or HTTP authorization here.
// Media references are managed transactionally by the repository.
export class BlockService {
  constructor(private readonly repository: BlockRepository) {}
  async list(pageId: string): Promise<ValidatedBlock[]> {
    const rows = await this.repository.findAll(parse(uuid, pageId));
    if (!rows) throw new AppError("Page not found", 404, "NOT_FOUND");
    return rows.map(validated);
  }
  async getById(pageId: string, blockId: string): Promise<ValidatedBlock> {
    const row = await this.repository.findById(parse(uuid, pageId), parse(uuid, blockId));
    if (!row) throw new AppError("Block not found", 404, "NOT_FOUND");
    return validated(row);
  }
  async create(pageId: string, input: unknown, actorId: string): Promise<ValidatedBlock> {
    return validated(
      requireWrite(
        await this.repository.append(
          parse(uuid, pageId),
          parse(pageBlockContentSchema, input),
          parse(uuid, actorId),
        ),
      ),
    );
  }
  async update(
    pageId: string,
    blockId: string,
    input: unknown,
    actorId: string,
  ): Promise<ValidatedBlock> {
    return validated(
      requireWrite(
        await this.repository.updateDraft(
          parse(uuid, pageId),
          parse(uuid, blockId),
          parse(updateBlockSchema, input),
          parse(uuid, actorId),
        ),
      ),
    );
  }
  async delete(pageId: string, blockId: string, actorId: string): Promise<void> {
    requireWrite(
      await this.repository.deleteDraft(
        parse(uuid, pageId),
        parse(uuid, blockId),
        parse(uuid, actorId),
      ),
    );
  }
  async reorder(pageId: string, input: unknown, actorId: string): Promise<ValidatedBlock[]> {
    return requireWrite(
      await this.repository.reorderDraft(
        parse(uuid, pageId),
        parse(reorderPageBlocksSchema, input),
        parse(uuid, actorId),
      ),
    ).map(validated);
  }
}
