import {
  createPageSchema,
  updatePageSchema,
  updatePageSeoSchema,
  pageIdParamsSchema,
  pageDetailResponseSchema,
  pageSlugAvailabilityQuerySchema,
  pageSlugAvailabilityResponseSchema,
  type CreatePageInput,
  type UpdatePageInput,
  type UpdatePageSeoInput,
  type PageSlugAvailabilityQuery,
} from "@corporate-web/contracts";
import { authenticatedRequest } from "@/services/api/authenticated-api";
const endpoint = "/admin/pages";
const path = (id: string) => `${endpoint}/${pageIdParamsSchema.parse({ id }).id}`;
export function createPage(input: CreatePageInput) {
  return authenticatedRequest(endpoint, pageDetailResponseSchema, {
    method: "POST",
    data: createPageSchema.parse(input),
  });
}
export function updatePage(id: string, input: UpdatePageInput) {
  return authenticatedRequest(path(id), pageDetailResponseSchema, {
    method: "PATCH",
    data: updatePageSchema.parse(input),
  });
}
export function updatePageSeo(id: string, input: UpdatePageSeoInput) {
  return authenticatedRequest(`${path(id)}/seo`, pageDetailResponseSchema, {
    method: "PATCH",
    data: updatePageSeoSchema.parse(input),
  });
}
export function checkPageSlug(query: PageSlugAvailabilityQuery, signal?: AbortSignal) {
  return authenticatedRequest(`${endpoint}/slug-availability`, pageSlugAvailabilityResponseSchema, {
    params: pageSlugAvailabilityQuerySchema.parse(query),
    ...(signal ? { signal } : {}),
  });
}
