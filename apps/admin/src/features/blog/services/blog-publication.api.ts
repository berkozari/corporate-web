import {
  blogIdParamsSchema,
  blogPublicationResponseSchema,
  blogPublicationCommandSchema,
  type BlogPublicationCommand,
} from "@corporate-web/contracts";
import { authenticatedRequest } from "@/services/api/authenticated-api";
import { blogKeys } from "./blog.api";
export const blogPublicationKey = (scope: string, id: string) =>
  [...blogKeys.root(scope), "publication", id] as const;
const path = (id: string) => `/admin/blog-posts/${blogIdParamsSchema.parse({ id }).id}/publication`;
export async function getBlogPublication(id: string, signal: AbortSignal) {
  return (await authenticatedRequest(path(id), blogPublicationResponseSchema, { signal })).data;
}
export async function commandBlogPublication(id: string, command: BlogPublicationCommand) {
  return (
    await authenticatedRequest(path(id), blogPublicationResponseSchema, {
      method: "POST",
      data: blogPublicationCommandSchema.parse(command),
    })
  ).data;
}
