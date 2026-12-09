import { resolvePageSeo } from "./page-seo.service.js";
import {
  isReservedPageSlug,
  pageIdSchema,
  pageSlugSchema,
  publishedPageSchema,
  type PublishedPageData,
} from "@corporate-web/contracts";
import { AppError } from "../../utils/app-error.js";
import type { PageRecord } from "./page-repository.js";
import type {
  PagePublicationRepository,
  PublicationWriteResult,
} from "./page-publication.repository.js";

function validateId(value: string): string {
  const result = pageIdSchema.safeParse(value);
  if (!result.success) throw new AppError("Invalid page identity", 400, "VALIDATION_ERROR");
  return result.data;
}
function missing(): AppError {
  return new AppError("Page not found", 404, "NOT_FOUND");
}
function resolve(result: PublicationWriteResult): PageRecord {
  if (result.kind === "missing") throw missing();
  if (result.kind === "conflict")
    throw new AppError("Page cannot change publication state", 409, "PAGE_STATE_CONFLICT");
  return result.value;
}
export class PagePublicationService {
  constructor(private readonly repository: PagePublicationRepository) {}
  async publish(id: string, actorId: string): Promise<PageRecord> {
    return resolve(await this.repository.publish(validateId(id), validateId(actorId)));
  }
  async unpublish(id: string, actorId: string): Promise<PageRecord> {
    return resolve(await this.repository.unpublish(validateId(id), validateId(actorId)));
  }
  // Internal public-facing projection; not an HTTP endpoint yet.
  async getPublishedBySlug(slug: string): Promise<PublishedPageData> {
    const result = pageSlugSchema.safeParse(slug);
    if (!result.success || isReservedPageSlug(result.data)) throw missing();
    const row = await this.repository.findPublishedBySlug(result.data);
    if (!row || row.publishedAt === null) throw missing();
    return publishedPageSchema.parse({
      title: row.title,
      slug: row.slug,
      body: row.body,
      seoTitle: row.seoTitle,
      seoDescription: row.seoDescription,
      publishedAt: row.publishedAt.toISOString(),
    });
  }
  async getPublishedSeoBySlug(slug: string) {
    return resolvePageSeo(await this.getPublishedBySlug(slug));
  }
}
