import { z } from "zod";
import {
  blogPostRelationshipsResponseSchema,
  replaceBlogPostRelationshipsSchema,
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
    tags: ["Blog Posts"],
    operationId,
    summary,
    description: `Requires an active ADMIN bearer session and ${permission}, blog-categories:read and blog-tags:read. Editorial data only.`,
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

export const blogRelationshipsPaths = {
  "/api/v1/admin/blog-posts/{id}/relationships": {
    get: operation(
      "getBlogPostRelationships",
      "Get editorial category and tag ID sets",
      "blog-posts:read",
      [id],
      blogPostRelationshipsResponseSchema,
    ),
    put: operation(
      "replaceBlogPostRelationships",
      "Atomically replace category and tag sets using expected-state comparison",
      "blog-posts:update",
      [id],
      blogPostRelationshipsResponseSchema,
      replaceBlogPostRelationshipsSchema,
    ),
  },
};
