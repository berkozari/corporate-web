import { z } from "zod";
import {
  previewIssueSchema,
  previewResolveSchema,
  previewIssueResponseSchema,
  revisionPreviewResponseSchema,
} from "@corporate-web/contracts";
function schema(value: z.ZodType) {
  const result = z.toJSONSchema(value, { io: "input" });
  delete result.$schema;
  return result;
}
const json = (value: object) => ({ "application/json": { schema: value } });
const body = (value: z.ZodType) => ({ required: true, content: json(schema(value)) });
const ok = (value: z.ZodType) => ({
  description: "Success; private, no-store",
  content: json(schema(value)),
});
const error = (description: string) => ({
  description,
  content: json({ $ref: "#/components/schemas/ErrorResponse" }),
});
const errors = {
  "400": error("Invalid input"),
  "404": error("Preview unavailable"),
  "409": error("Revision or token limit conflict"),
  "413": error("Payload too large"),
  "415": error("Unsupported media type"),
  "429": error("Rate limit exceeded"),
  "500": error("Unexpected error"),
  "503": error("Dependency unavailable"),
};
const adminErrors = {
  ...errors,
  "401": error("Authentication required"),
  "403": error("Insufficient permissions"),
};
const id = { name: "id", in: "path", required: true, schema: { type: "string", format: "uuid" } };
const tokenId = { ...id, name: "tokenId" };
const base = { tags: ["Pages"], security: [{ BearerAuth: [] }] };
export const revisionPreviewPaths = {
  "/api/v1/admin/pages/{id}/revisions/working/preview-tokens": {
    post: {
      ...base,
      operationId: "issueRevisionPreviewToken",
      summary: "Issue a version-bound preview token",
      parameters: [id],
      requestBody: body(previewIssueSchema),
      responses: { "201": ok(previewIssueResponseSchema), ...adminErrors },
    },
  },
  "/api/v1/admin/pages/{id}/revisions/working/preview-tokens/{tokenId}": {
    delete: {
      ...base,
      operationId: "revokeRevisionPreviewToken",
      summary: "Revoke a preview grant",
      parameters: [id, tokenId],
      responses: { "204": { description: "Revoked" }, ...adminErrors },
    },
  },
  "/api/v1/preview/resolve": {
    post: {
      tags: ["Pages"],
      security: [],
      operationId: "resolveRevisionPreview",
      summary: "Resolve a private localized draft preview with a capability token",
      description:
        "Send the token in the JSON body, never in a URL. A valid token grants read access only to its exact locale and revision version.",
      requestBody: body(previewResolveSchema),
      responses: { "200": ok(revisionPreviewResponseSchema), ...errors },
    },
  },
};
