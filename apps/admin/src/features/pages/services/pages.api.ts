import { z } from "zod";
import {
  pageIdParamsSchema,
  pageListQuerySchema,
  pageListResponseSchema,
  pageDetailResponseSchema,
  pagePublicationBodySchema,
  type PageListQuery,
} from "@corporate-web/contracts";
import { authenticatedRequest } from "@/services/api/authenticated-api";
import { queryKeys } from "@/lib/query-keys";

const endpoint = "/admin/pages";
const pagePath = (id: string) => `${endpoint}/${pageIdParamsSchema.parse({ id }).id}`;
export const pageKeys = {
  root: (scope: string) => [...queryKeys.session.scope(scope), "pages"] as const,
  list: (scope: string, query: PageListQuery) => [...pageKeys.root(scope), "list", query] as const,
  detail: (scope: string, id: string) => [...pageKeys.root(scope), "detail", id] as const,
};
export function listPages(query: PageListQuery, signal: AbortSignal) {
  return authenticatedRequest(endpoint, pageListResponseSchema, {
    params: pageListQuerySchema.parse(query),
    signal,
  });
}
export function getPage(id: string, signal: AbortSignal) {
  return authenticatedRequest(pagePath(id), pageDetailResponseSchema, { signal });
}
export function publishPage(id: string) {
  return authenticatedRequest(`${pagePath(id)}/publish`, pageDetailResponseSchema, {
    method: "POST",
    data: pagePublicationBodySchema.parse({}),
  });
}
export function unpublishPage(id: string) {
  return authenticatedRequest(`${pagePath(id)}/unpublish`, pageDetailResponseSchema, {
    method: "POST",
    data: pagePublicationBodySchema.parse({}),
  });
}
export function deletePage(id: string) {
  return authenticatedRequest(pagePath(id), z.undefined(), { method: "DELETE" });
}
