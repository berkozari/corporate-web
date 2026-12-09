import type { z } from "zod";
import type { PaginatedResult } from "@corporate-web/contracts";
import { AppError } from "../../utils/app-error.js";
import { createPaginationMeta } from "../../utils/pagination.js";
import {
  createPageSchema,
  pageIdSchema,
  pageListQuerySchema,
  pageSlugSchema,
  updatePageSchema,
} from "./page-input.js";
import {
  PageSlugConflictError,
  type DraftWriteResult,
  type PageRecord,
  type PageRepository,
  type PageSummary,
} from "./page-repository.js";

function parse<T>(schema: z.ZodType<T>, input: unknown): T {
  const result = schema.safeParse(input);
  if (!result.success) throw new AppError("Invalid page input", 400, "VALIDATION_ERROR");
  return result.data;
}
function missing(): AppError {
  return new AppError("Page not found", 404, "NOT_FOUND");
}
function requireDraftResult<T>(result: DraftWriteResult<T>): T {
  if (result.kind === "missing") throw missing();
  if (result.kind === "conflict")
    throw new AppError("Only draft pages can be changed", 409, "PAGE_STATE_CONFLICT");
  return result.value;
}
function mapError(error: unknown): never {
  if (error instanceof PageSlugConflictError)
    throw new AppError("Page slug already exists", 409, "PAGE_SLUG_CONFLICT");
  throw error;
}
// Internal service; HTTP authentication and authorization belong to the next task.
export class PageService {
  constructor(private readonly repository: PageRepository) {}
  async create(input: unknown, actorId: string): Promise<PageRecord> {
    const data = parse(createPageSchema, input);
    const actor = parse(pageIdSchema, actorId);
    try {
      return await this.repository.create(data, actor);
    } catch (error) {
      mapError(error);
    }
  }
  async getById(id: string): Promise<PageRecord> {
    const record = await this.repository.findById(parse(pageIdSchema, id));
    if (!record) throw missing();
    return record;
  }
  // Includes drafts: never expose this method directly as a public page lookup.
  async getBySlug(slug: string): Promise<PageRecord> {
    const record = await this.repository.findBySlug(parse(pageSlugSchema, slug));
    if (!record) throw missing();
    return record;
  }
  async list(input: unknown): Promise<PaginatedResult<PageSummary>> {
    const query = parse(pageListQuerySchema, input);
    const { items, total } = await this.repository.findPage(query);
    return { items, pagination: createPaginationMeta(query, total) };
  }
  async update(id: string, input: unknown, actorId: string): Promise<PageRecord> {
    const pageId = parse(pageIdSchema, id);
    const data = parse(updatePageSchema, input);
    const actor = parse(pageIdSchema, actorId);
    try {
      return requireDraftResult(await this.repository.updateDraft(pageId, data, actor));
    } catch (error) {
      mapError(error);
    }
  }
  async delete(id: string): Promise<void> {
    requireDraftResult(await this.repository.deleteDraft(parse(pageIdSchema, id)));
  }
}
