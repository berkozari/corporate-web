import { z } from "zod";
import {
  blogPublicationCommandSchema,
  blogPublicationStatusSchema,
  blogRevisionSummarySchema,
  blogPublicationSnapshotSchema,
} from "@corporate-web/contracts";

// The recursive body policy is enforced by the shared runtime validator. Document the
// outer JSON shape without invoking JSON Schema conversion on z.custom().
const body = z.strictObject({
  type: z.literal("doc"),
  content: z.array(z.looseObject({})).max(500),
});
const snapshot = blogPublicationSnapshotSchema.extend({
  en: blogPublicationSnapshotSchema.shape.en.extend({ body }),
  tr: blogPublicationSnapshotSchema.shape.tr.extend({ body }),
});
const response = z.strictObject({
  success: z.literal(true),
  data: blogPublicationStatusSchema.extend({
    working: blogRevisionSummarySchema.extend({ snapshot }).nullable(),
  }),
});
function json(input: z.ZodType, io: "input" | "output" = "output") {
  const schema = z.toJSONSchema(input, { io });
  delete schema.$schema;
  return { "application/json": { schema } };
}
function operation(write: boolean) {
  const errors = Object.fromEntries(
    [400, 401, 403, 404, 409, 413, 429, 500, 503].map((code) => [
      String(code),
      {
        description: `HTTP ${code}`,
        content: { "application/json": { schema: { $ref: "#/components/schemas/ErrorResponse" } } },
      },
    ]),
  );
  return {
    tags: ["Blog Posts"],
    operationId: write ? "commandBlogPublication" : "getBlogPublication",
    summary: write
      ? "Submit, approve, withdraw, publish or unpublish a bilingual blog revision"
      : "Get publication readiness, frozen review snapshot, live revision and recent history",
    description:
      "ADMIN only; requires blog-posts:publish and blog-posts:read (GET) or blog-posts:update (POST). Both locales are published atomically. No public access is exposed by this route.",
    security: [{ BearerAuth: [] }],
    parameters: [
      { name: "id", in: "path", required: true, schema: { type: "string", format: "uuid" } },
    ],
    ...(write
      ? { requestBody: { required: true, content: json(blogPublicationCommandSchema, "input") } }
      : {}),
    responses: { "200": { description: "Publication status", content: json(response) }, ...errors },
  };
}
export const blogPublicationPaths = {
  "/api/v1/admin/blog-posts/{id}/publication": { get: operation(false), post: operation(true) },
};
