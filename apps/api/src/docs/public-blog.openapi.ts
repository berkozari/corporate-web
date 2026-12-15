import { z } from "zod";
import { publicBlogListResponseSchema, publicBlogDetailSchema } from "@corporate-web/contracts";
const body = z.strictObject({
  type: z.literal("doc"),
  content: z.array(z.looseObject({})).max(500),
});
const detail = z.strictObject({
  success: z.literal(true),
  data: publicBlogDetailSchema.extend({ body }),
});
function json(input: z.ZodType) {
  const schema = z.toJSONSchema(input);
  delete schema.$schema;
  return { "application/json": { schema } };
}
const errors = Object.fromEntries(
  [400, 404, 429, 500, 503].map((status) => [
    String(status),
    {
      description: `HTTP ${status}`,
      content: { "application/json": { schema: { $ref: "#/components/schemas/ErrorResponse" } } },
    },
  ]),
);
const locale = {
  name: "locale",
  in: "path",
  required: true,
  schema: { type: "string", enum: ["en", "tr"] },
};
const slug = {
  name: "slug",
  in: "path",
  required: true,
  schema: { type: "string", maxLength: 150 },
};
export const publicBlogPaths = {
  "/api/v1/public/blog": {
    get: {
      tags: ["Public Blog"],
      operationId: "listPublicBlog",
      summary: "List published localized blog posts",
      security: [],
      parameters: [
        { ...locale, in: "query" },
        ...["page", "limit"].map((name) => ({
          name,
          in: "query",
          schema: { type: "integer", minimum: 1, maximum: 20, default: name === "page" ? 1 : 10 },
        })),
        ...["categoryId", "tagId"].map((name) => ({
          name,
          in: "query",
          schema: { type: "string", format: "uuid" },
        })),
      ],
      responses: {
        "200": { description: "Published cards", content: json(publicBlogListResponseSchema) },
        ...errors,
      },
    },
  },
  "/api/v1/public/blog/{locale}/{slug}": {
    get: {
      tags: ["Public Blog"],
      operationId: "getPublicBlog",
      summary: "Resolve a published locale and related posts",
      security: [],
      parameters: [locale, slug],
      responses: { "200": { description: "Published detail", content: json(detail) }, ...errors },
    },
  },
  "/api/v1/public/blog/{locale}/{slug}/media/{mediaId}": {
    get: {
      tags: ["Public Blog"],
      operationId: "getPublicBlogImage",
      summary: "Read an authorized published blog WebP image",
      security: [],
      parameters: [
        locale,
        slug,
        { name: "mediaId", in: "path", required: true, schema: { type: "string", format: "uuid" } },
      ],
      responses: {
        "200": {
          description: "Processed image",
          content: { "image/webp": { schema: { type: "string", format: "binary" } } },
        },
        ...errors,
      },
    },
  },
};
