import type { PageBlockType, PageStatus } from "../../generated/prisma/enums.js";

export const PAGE_BLOCK_TYPES = [
  "HERO",
  "RICH_TEXT",
  "IMAGE",
  "GALLERY",
  "FEATURES",
  "CTA",
  "FAQ",
  "STATISTICS",
  "SPACER",
] as const satisfies readonly PageBlockType[];

// Public ordering will use contiguous positions. The wider storage range allows
// collision-free temporary positions during transactional reordering.
export const MAX_BLOCK_POSITION = 2_147_483_647;
export const MAX_BLOCK_SCHEMA_VERSION = 32_767;
export const MAX_BLOCK_DATA_BYTES = 65_536;
export const MAX_BLOCKS_PER_PAGE = 100;

export function isPageBlockType(value: unknown): value is PageBlockType {
  return PAGE_BLOCK_TYPES.some((type) => type === value);
}

export function isBlockPosition(value: unknown): value is number {
  return (
    typeof value === "number" &&
    Number.isInteger(value) &&
    value >= 0 &&
    value <= MAX_BLOCK_POSITION
  );
}

export function isBlockSchemaVersion(value: unknown): value is number {
  return (
    typeof value === "number" &&
    Number.isInteger(value) &&
    value >= 1 &&
    value <= MAX_BLOCK_SCHEMA_VERSION
  );
}

export function canWritePageBlocks(status: PageStatus): boolean {
  return status === "DRAFT";
}
