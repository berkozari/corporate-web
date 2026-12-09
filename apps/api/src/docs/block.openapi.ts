import { z } from "zod";
import {
  createPageBlockSchema,
  updatePageBlockSchema,
  reorderPageBlocksSchema,
  pageBlockResponseSchema,
  pageBlockListResponseSchema,
} from "@corporate-web/contracts";
function schema(input: z.ZodType) {
  const result = z.toJSONSchema(input, { io: "input" });
  delete result.$schema;
  return result;
}
function json(input: object) {
  return { "application/json": { schema: input } };
}
function ok(input: z.ZodType) {
  return { description: "Success", content: json(schema(input)) };
}
function error(description: string) {
  return { description, content: json({ $ref: "#/components/schemas/ErrorResponse" }) };
}
function body(input: z.ZodType) {
  return { required: true, content: json(schema(input)) };
}
const common = {
  tags: ["Pages"],
  security: [{ BearerAuth: [] }],
  description:
    "Requires active ADMIN bearer session. Selected media must be READY images. Content and media references are committed together.",
};
const errors = {
  "400": error("Invalid request"),
  "401": error("Authentication required"),
  "403": error("Insufficient permissions"),
  "404": error("Page or block not found"),
  "429": error("Rate limit exceeded"),
  "500": error("Unexpected server error"),
  "503": error("Required dependency unavailable"),
};
const writes = {
  ...errors,
  "409": error("State, limit, type, order or media conflict"),
  "413": error("Payload too large"),
  "415": error("Unsupported media type"),
};
const page = {
  name: "pageId",
  in: "path",
  required: true,
  schema: { type: "string", format: "uuid" },
};
const block = {
  name: "blockId",
  in: "path",
  required: true,
  schema: { type: "string", format: "uuid" },
};
export const blockPaths = {
  "/api/v1/admin/pages/{pageId}/blocks": {
    get: {
      ...common,
      operationId: "listPageBlocks",
      summary: "List ordered page blocks",
      parameters: [page],
      responses: { "200": ok(pageBlockListResponseSchema), ...errors },
    },
    post: {
      ...common,
      operationId: "createPageBlock",
      summary: "Append a draft block",
      parameters: [page],
      requestBody: body(createPageBlockSchema),
      responses: { "201": ok(pageBlockResponseSchema), ...writes },
    },
  },
  "/api/v1/admin/pages/{pageId}/blocks/{blockId}": {
    get: {
      ...common,
      operationId: "getPageBlock",
      summary: "Get a page block",
      parameters: [page, block],
      responses: { "200": ok(pageBlockResponseSchema), ...errors },
    },
    patch: {
      ...common,
      operationId: "updatePageBlock",
      summary: "Update draft block content or visibility",
      parameters: [page, block],
      requestBody: body(updatePageBlockSchema),
      responses: { "200": ok(pageBlockResponseSchema), ...writes },
    },
    delete: {
      ...common,
      operationId: "deletePageBlock",
      summary: "Delete a draft block",
      parameters: [page, block],
      responses: { "204": { description: "Block deleted" }, ...writes },
    },
  },
  "/api/v1/admin/pages/{pageId}/blocks/order": {
    put: {
      ...common,
      operationId: "reorderPageBlocks",
      summary: "Replace the full block order if the expected order still matches",
      parameters: [page],
      requestBody: body(reorderPageBlocksSchema),
      responses: { "200": ok(pageBlockListResponseSchema), ...writes },
    },
  },
};
