import type { Page } from "../../generated/prisma/client.js";
import type { CreatePageInput, PageListQuery, UpdatePageInput } from "./page-input.js";

export type PageSummary = Pick<
  Page,
  | "id"
  | "title"
  | "slug"
  | "status"
  | "createdById"
  | "updatedById"
  | "publishedAt"
  | "createdAt"
  | "updatedAt"
>;
export type PageRecord = Page;
export type DraftWriteResult<T> =
  { kind: "updated"; value: T } | { kind: "missing" } | { kind: "conflict" };
export class PageSlugConflictError extends Error {
  constructor() {
    super("Page slug already exists");
    this.name = "PageSlugConflictError";
  }
}
export interface PageRepository {
  create(input: CreatePageInput, actorId: string): Promise<PageRecord>;
  findById(id: string): Promise<PageRecord | null>;
  findBySlug(slug: string): Promise<PageRecord | null>;
  findPage(query: PageListQuery): Promise<{ items: PageSummary[]; total: number }>;
  updateDraft(
    id: string,
    input: UpdatePageInput,
    actorId: string,
  ): Promise<DraftWriteResult<PageRecord>>;
  deleteDraft(id: string): Promise<DraftWriteResult<null>>;
}
