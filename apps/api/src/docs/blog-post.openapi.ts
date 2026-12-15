import { z } from "zod";
import {
  createBlogPostSchema,
  blogPostDetailSchema,
  blogPostTranslationSchema,
  blogPostListResponseSchema,
  blogPostTranslationInputSchema,
  blogPostMediaSchema,
  blogPostMediaResponseSchema,
} from "@corporate-web/contracts";

// OpenAPI describes the outer envelope; recursive allowlist validation is enforced at runtime.
const document = z
  .strictObject({ type: z.literal("doc"), content: z.array(z.looseObject({})).max(500) })
  .describe(
    "Tiptap JSON: approved nodes and marks only; 200000 UTF-8 bytes, 12 node levels, 2000 nodes, 500 children per container. Links are HTTPS or root-relative. HTML, embedded media and arbitrary attributes are rejected.",
  );
const documentedCreate = createBlogPostSchema.extend({
  body: document.default({ type: "doc", content: [] }),
});
const documentedUpdate = z
  .strictObject({
    ...createBlogPostSchema.shape,
    excerpt: createBlogPostSchema.shape.excerpt.unwrap(),
    body: document,
    seoTitle: createBlogPostSchema.shape.seoTitle.unwrap(),
    seoDescription: createBlogPostSchema.shape.seoDescription.unwrap(),
    isFeatured: createBlogPostSchema.shape.isFeatured.unwrap(),
  })
  .partial();
const documentedTranslation = blogPostTranslationInputSchema.extend({
  body: document.default({ type: "doc", content: [] }),
});
const postDetail = z.strictObject({
  success: z.literal(true),
  data: blogPostDetailSchema.extend({ body: document }),
});
const translationDetail = blogPostTranslationSchema.extend({ body: document });
const translationResponse = z.strictObject({ success: z.literal(true), data: translationDetail });
const translationList = z.strictObject({
  success: z.literal(true),
  data: z.array(translationDetail),
});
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
    tags: ["Blog Posts"],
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
  query("authorId", { type: "string", format: "uuid" }),
  query("categoryId", { type: "string", format: "uuid" }),
  query("tagId", { type: "string", format: "uuid" }),
  query("isFeatured", { type: "boolean" }),
  query("sortBy", {
    type: "string",
    enum: ["title", "slug", "createdAt", "updatedAt"],
    default: "updatedAt",
  }),
  query("sortOrder", { type: "string", enum: ["asc", "desc"], default: "desc" }),
];
export const blogPostPaths = {
  "/api/v1/admin/blog-posts": {
    get: operation(
      "listBlogPosts",
      "List editorial blogPosts",
      "blog-posts:read",
      list,
      blogPostListResponseSchema,
    ),
    post: operation(
      "createBlogPost",
      "Create an editorial blogPost",
      "blog-posts:create",
      [],
      postDetail,
      documentedCreate,
      "201",
    ),
  },
  "/api/v1/admin/blog-posts/{id}": {
    get: operation("getBlogPost", "Get blogPost detail", "blog-posts:read", [id], postDetail),
    patch: operation(
      "updateBlogPost",
      "Patch editorial blogPost fields",
      "blog-posts:update",
      [id],
      postDetail,
      documentedUpdate,
    ),
    delete: operation(
      "deleteBlogPost",
      "Delete blogPost, translations and cover reference",
      "blog-posts:delete",
      [id],
      undefined,
      undefined,
      "204",
    ),
  },
  "/api/v1/admin/blog-posts/{id}/translations": {
    get: operation(
      "listBlogPostTranslations",
      "List blogPost translations",
      "blog-posts:read",
      [id],
      translationList,
    ),
  },
  "/api/v1/admin/blog-posts/{id}/translations/{locale}": {
    get: operation(
      "getBlogPostTranslation",
      "Get Turkish blogPost translation",
      "blog-posts:read",
      [id, locale],
      translationResponse,
    ),
    put: operation(
      "putBlogPostTranslation",
      "Create or replace Turkish blogPost translation",
      "blog-posts:update",
      [id, locale],
      translationResponse,
      documentedTranslation,
    ),
    delete: operation(
      "deleteBlogPostTranslation",
      "Delete Turkish blogPost translation",
      "blog-posts:update",
      [id, locale],
      undefined,
      undefined,
      "204",
    ),
  },
  "/api/v1/admin/blog-posts/{id}/media": {
    get: operation(
      "getBlogPostMedia",
      "Get blogPost cover image reference",
      "blog-posts:read",
      [id],
      blogPostMediaResponseSchema,
    ),
    patch: operation(
      "updateBlogPostMedia",
      "Set or clear blogPost cover image reference",
      "blog-posts:update",
      [id],
      blogPostMediaResponseSchema,
      blogPostMediaSchema,
    ),
  },
};
