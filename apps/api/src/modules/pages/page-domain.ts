import type { PageStatus } from "../../generated/prisma/enums.js";

export const MAX_PAGE_SLUG_LENGTH = 150;
export const MAX_PAGE_BODY_LENGTH = 100_000;

export function isPageSlug(value: string): boolean {
  return (
    value.length > 0 &&
    value.length <= MAX_PAGE_SLUG_LENGTH &&
    /^[a-z0-9]+(?:-[a-z0-9]+)*$/.exec(value)?.[0] === value
  );
}

export function canTransitionPage(from: PageStatus, to: PageStatus): boolean {
  return (from === "DRAFT" && to === "PUBLISHED") || (from === "PUBLISHED" && to === "DRAFT");
}

export function isPagePublicationConsistent(status: PageStatus, publishedAt: Date | null): boolean {
  return status === "DRAFT"
    ? publishedAt === null
    : status === "PUBLISHED" && publishedAt !== null && Number.isFinite(publishedAt.getTime());
}
