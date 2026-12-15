import { z } from "zod";
import {
  createBlogTagSchema,
  updateBlogTaxonomySchema,
  blogTaxonomyDetailResponseSchema,
  blogTaxonomyListResponseSchema,
  blogTagTranslationInputSchema,
  blogTagTranslationResponseSchema,
  blogTagTranslationListResponseSchema,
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
    tags: ["Blog Tags"],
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
      "409": error("Unique field or relationship conflict"),
      ...(body ? { "413": error("Payload too large") } : {}),
      "429": error("Rate limit exceeded"),
      "500": error("Unexpected server error"),
      "503": error("Dependency unavailable"),
    },
  };
}
const id = { name: "id", in: "path", required: true, schema: { type: "string", format: "uuid" } };
const locale = {
  name: "locale",
  in: "path",
  required: true,
  schema: { type: "string", enum: ["tr"] },
};
const query = (name: string, schema: object) => ({ name, in: "query", required: false, schema });
const list = [
  query("page", { type: "integer", minimum: 1, maximum: 10000, default: 1 }),
  query("limit", { type: "integer", minimum: 1, maximum: 100, default: 20 }),
  query("search", { type: "string", minLength: 1, maxLength: 100 }),
  query("sortBy", {
    type: "string",
    enum: ["name", "slug", "createdAt", "updatedAt"],
    default: "name",
  }),
  query("sortOrder", { type: "string", enum: ["asc", "desc"], default: "asc" }),
];
export const blogTagPaths = {
  "/api/v1/admin/blog-tags": {
    get: operation(
      "listBlogTags",
      "List editorial blogTags",
      "blog-tags:read",
      list,
      blogTaxonomyListResponseSchema,
    ),
    post: operation(
      "createBlogTag",
      "Create an editorial blogTag",
      "blog-tags:create",
      [],
      blogTaxonomyDetailResponseSchema,
      createBlogTagSchema,
      "201",
    ),
  },
  "/api/v1/admin/blog-tags/{id}": {
    get: operation(
      "getBlogTag",
      "Get blogTag detail",
      "blog-tags:read",
      [id],
      blogTaxonomyDetailResponseSchema,
    ),
    patch: operation(
      "updateBlogTag",
      "Patch editorial blogTag fields",
      "blog-tags:update",
      [id],
      blogTaxonomyDetailResponseSchema,
      updateBlogTaxonomySchema,
    ),
    delete: operation(
      "deleteBlogTag",
      "Delete unused tag and translations",
      "blog-tags:delete",
      [id],
      undefined,
      undefined,
      "204",
    ),
  },
  "/api/v1/admin/blog-tags/{id}/translations": {
    get: operation(
      "listBlogTagTranslations",
      "List blogTag translations",
      "blog-tags:read",
      [id],
      blogTagTranslationListResponseSchema,
    ),
  },
  "/api/v1/admin/blog-tags/{id}/translations/{locale}": {
    get: operation(
      "getBlogTagTranslation",
      "Get Turkish blogTag translation",
      "blog-tags:read",
      [id, locale],
      blogTagTranslationResponseSchema,
    ),
    put: operation(
      "putBlogTagTranslation",
      "Create or replace Turkish blogTag translation",
      "blog-tags:update",
      [id, locale],
      blogTagTranslationResponseSchema,
      blogTagTranslationInputSchema,
    ),
    delete: operation(
      "deleteBlogTagTranslation",
      "Delete Turkish blogTag translation",
      "blog-tags:update",
      [id, locale],
      undefined,
      undefined,
      "204",
    ),
  },
};
