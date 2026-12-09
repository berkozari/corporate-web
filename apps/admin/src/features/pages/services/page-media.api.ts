import {
  pageIdParamsSchema,
  pageMediaResponseSchema,
  updatePageMediaSchema,
  type UpdatePageMediaInput,
} from "@corporate-web/contracts";
import { authenticatedRequest } from "@/services/api/authenticated-api";
const endpoint = (id: string) => `/admin/pages/${pageIdParamsSchema.parse({ id }).id}/media`;
export function getPageMedia(id: string, signal: AbortSignal) {
  return authenticatedRequest(endpoint(id), pageMediaResponseSchema, { signal });
}
export function updatePageMedia(id: string, input: UpdatePageMediaInput, signal?: AbortSignal) {
  return authenticatedRequest(endpoint(id), pageMediaResponseSchema, {
    method: "PATCH",
    data: updatePageMediaSchema.parse(input),
    ...(signal ? { signal } : {}),
  });
}
