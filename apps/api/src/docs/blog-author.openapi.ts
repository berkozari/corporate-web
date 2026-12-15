import { z } from "zod";
import {
  createBlogAuthorSchema,
  updateBlogAuthorSchema,
  blogAuthorDetailResponseSchema,
  blogAuthorListResponseSchema,
  blogAuthorMediaSchema,
  blogAuthorMediaResponseSchema,
} from "@corporate-web/contracts";

function json(input: z.ZodType, io: "input" | "output" = "output") {
  const schema = z.toJSONSchema(input, { io });
  delete schema.$schema;
  return { "application/json": { schema } };
}
function error(description: string) {
  return {
    description,
    content: { "application/json": { schema: { $ref: "#/components/schemas/ErrorResponse" } } },
  };
}
function operation(
  operationId: string,
  summary: string,
  permission: string,
  parameters: object[],
  response?: z.ZodType,
  body?: z.ZodType,
  status = "200",
) {
  return {
    tags: ["Blog Authors"],
    operationId,
    summary,
    description: `Requires an active ADMIN bearer session and ${permission}. Editorial data only.`,
    security: [{ BearerAuth: [] }],
    parameters,
    ...(body ? { requestBody: { required: true, content: json(body, "input") } } : {}),
    responses: {
      [status]: response
        ? { description: "Success", content: json(response) }
        : { description: "No content" },
      "400": error("Invalid request"),
      "401": error("Authentication required"),
      "403": error("Insufficient permissions"),
      "404": error("Resource not found"),
      "409": error("Unique field, relationship or media state conflict"),
      ...(body ? { "413": error("Payload too large") } : {}),
      "429": error("Rate limit exceeded"),
      "500": error("Unexpected server error"),
      "503": error("Dependency unavailable"),
    },
  };
}
const id = { name: "id", in: "path", required: true, schema: { type: "string", format: "uuid" } };
const query = (name: string, schema: object) => ({ name, in: "query", required: false, schema });
const list = [
  query("page", { type: "integer", minimum: 1, maximum: 10000, default: 1 }),
  query("limit", { type: "integer", minimum: 1, maximum: 100, default: 20 }),
  query("search", { type: "string", minLength: 1, maxLength: 100 }),
  query("isActive", { type: "boolean" }),
  query("sortBy", {
    type: "string",
    enum: ["displayName", "slug", "createdAt", "updatedAt"],
    default: "createdAt",
  }),
  query("sortOrder", { type: "string", enum: ["asc", "desc"], default: "desc" }),
];
export const blogAuthorPaths = {
  "/api/v1/admin/blog-authors": {
    get: operation(
      "listBlogAuthors",
      "List editorial blogAuthors",
      "blog-authors:read",
      list,
      blogAuthorListResponseSchema,
    ),
    post: operation(
      "createBlogAuthor",
      "Create an editorial blogAuthor",
      "blog-authors:create",
      [],
      blogAuthorDetailResponseSchema,
      createBlogAuthorSchema,
      "201",
    ),
  },
  "/api/v1/admin/blog-authors/{id}": {
    get: operation(
      "getBlogAuthor",
      "Get blogAuthor detail",
      "blog-authors:read",
      [id],
      blogAuthorDetailResponseSchema,
    ),
    patch: operation(
      "updateBlogAuthor",
      "Patch editorial blogAuthor fields",
      "blog-authors:update",
      [id],
      blogAuthorDetailResponseSchema,
      updateBlogAuthorSchema,
    ),
    delete: operation(
      "deleteBlogAuthor",
      "Delete blogAuthor, photo reference if unused",
      "blog-authors:delete",
      [id],
      undefined,
      undefined,
      "204",
    ),
  },
  "/api/v1/admin/blog-authors/{id}/media": {
    get: operation(
      "getBlogAuthorMedia",
      "Get blogAuthor profile photo reference",
      "blog-authors:read",
      [id],
      blogAuthorMediaResponseSchema,
    ),
    patch: operation(
      "updateBlogAuthorMedia",
      "Set or clear blogAuthor profile photo reference",
      "blog-authors:update",
      [id],
      blogAuthorMediaResponseSchema,
      blogAuthorMediaSchema,
    ),
  },
};
