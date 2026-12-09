import type { PageBlockContent, ReorderPageBlocksInput } from "@corporate-web/contracts";
import type { PageBlock } from "../../generated/prisma/client.js";

export type BlockRecord = PageBlock;
export type BlockPatch = {
  content?: PageBlockContent | undefined;
  isEnabled?: boolean | undefined;
};
export type BlockWriteResult<T> =
  | { kind: "ok"; value: T }
  | {
      kind:
        | "missing-page"
        | "missing-block"
        | "state-conflict"
        | "limit"
        | "type-conflict"
        | "order-conflict";
    };

export interface BlockRepository {
  findAll(pageId: string): Promise<BlockRecord[] | null>;
  findById(pageId: string, blockId: string): Promise<BlockRecord | null>;
  append(
    pageId: string,
    content: PageBlockContent,
    actorId: string,
  ): Promise<BlockWriteResult<BlockRecord>>;
  updateDraft(
    pageId: string,
    blockId: string,
    patch: BlockPatch,
    actorId: string,
  ): Promise<BlockWriteResult<BlockRecord>>;
  deleteDraft(pageId: string, blockId: string, actorId: string): Promise<BlockWriteResult<null>>;
  reorderDraft(
    pageId: string,
    input: ReorderPageBlocksInput,
    actorId: string,
  ): Promise<BlockWriteResult<BlockRecord[]>>;
}
