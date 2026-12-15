import { z } from "zod";
import {
  createBlogCategorySchema,
  updateBlogTaxonomySchema,
  blogTaxonomyDetailResponseSchema,
  blogTaxonomyListResponseSchema,
  blogCategoryTranslationInputSchema,
  blogCategoryTranslationResponseSchema,
  blogCategoryTranslationListResponseSchema,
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
    tags: ["Blog Categories"],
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
export const blogCategoryPaths = {
  "/api/v1/admin/blog-categories": {
    get: operation(
      "listBlogCategories",
      "List editorial blog categories",
      "blog-categories:read",
      list,
      blogTaxonomyListResponseSchema,
    ),
    post: operation(
      "createBlogCategory",
      "Create an editorial blogCategory",
      "blog-categories:create",
      [],
      blogTaxonomyDetailResponseSchema,
      createBlogCategorySchema,
      "201",
    ),
  },
  "/api/v1/admin/blog-categories/{id}": {
    get: operation(
      "getBlogCategory",
      "Get blogCategory detail",
      "blog-categories:read",
      [id],
      blogTaxonomyDetailResponseSchema,
    ),
    patch: operation(
      "updateBlogCategory",
      "Patch editorial blogCategory fields",
      "blog-categories:update",
      [id],
      blogTaxonomyDetailResponseSchema,
      updateBlogTaxonomySchema,
    ),
    delete: operation(
      "deleteBlogCategory",
      "Delete unused category and translations",
      "blog-categories:delete",
      [id],
      undefined,
      undefined,
      "204",
    ),
  },
  "/api/v1/admin/blog-categories/{id}/translations": {
    get: operation(
      "listBlogCategoryTranslations",
      "List blogCategory translations",
      "blog-categories:read",
      [id],
      blogCategoryTranslationListResponseSchema,
    ),
  },
  "/api/v1/admin/blog-categories/{id}/translations/{locale}": {
    get: operation(
      "getBlogCategoryTranslation",
      "Get Turkish blogCategory translation",
      "blog-categories:read",
      [id, locale],
      blogCategoryTranslationResponseSchema,
    ),
    put: operation(
      "putBlogCategoryTranslation",
      "Create or replace Turkish blogCategory translation",
      "blog-categories:update",
      [id, locale],
      blogCategoryTranslationResponseSchema,
      blogCategoryTranslationInputSchema,
    ),
    delete: operation(
      "deleteBlogCategoryTranslation",
      "Delete Turkish blogCategory translation",
      "blog-categories:update",
      [id, locale],
      undefined,
      undefined,
      "204",
    ),
  },
};
