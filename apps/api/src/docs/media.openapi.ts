import { z } from "zod";
import {
  mediaListResponseSchema,
  mediaDetailResponseSchema,
  mediaPreviewResponseSchema,
  mediaCreateUploadRequestSchema,
  mediaCreateUploadResponseSchema,
  mediaCompleteUploadResponseSchema,
  mediaKindSchema,
  mediaStatusSchema,
  mediaVariantKindSchema,
} from "@corporate-web/contracts";
function schema(input: z.ZodType) {
  const result = z.toJSONSchema(input);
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
const base = {
  tags: ["Media"],
  security: [{ BearerAuth: [] }],
  description: "Requires an active ADMIN bearer session.",
};
const denied = {
  "400": error("Invalid request"),
  "401": error("Authentication required"),
  "403": error("Insufficient permissions"),
  "429": error("Rate limit exceeded"),
  "500": error("Unexpected server error"),
  "503": error("Required dependency unavailable"),
};
const missing = { "404": error("Media not found") };
const conflict = { "409": error("Media state conflict") };
const bodyErrors = { "413": error("Payload too large"), "415": error("Unsupported media type") };
const id = { name: "id", in: "path", required: true, schema: { type: "string", format: "uuid" } };
export const mediaPaths = {
  "/api/v1/admin/media": {
    get: {
      ...base,
      operationId: "listAdminMedia",
      summary: "List media assets",
      parameters: [
        {
          name: "page",
          in: "query",
          schema: { type: "integer", minimum: 1, maximum: 10000, default: 1 },
        },
        {
          name: "limit",
          in: "query",
          schema: { type: "integer", minimum: 1, maximum: 100, default: 20 },
        },
        { name: "search", in: "query", schema: { type: "string", minLength: 1, maxLength: 100 } },
        { name: "status", in: "query", schema: schema(mediaStatusSchema) },
        { name: "kind", in: "query", schema: schema(mediaKindSchema) },
        {
          name: "sortBy",
          in: "query",
          schema: {
            type: "string",
            enum: ["createdAt", "updatedAt", "originalFilename"],
            default: "createdAt",
          },
        },
        {
          name: "sortOrder",
          in: "query",
          schema: { type: "string", enum: ["asc", "desc"], default: "desc" },
        },
      ],
      responses: { "200": ok(mediaListResponseSchema), ...denied },
    },
  },
  "/api/v1/admin/media/{id}": {
    delete: {
      ...base,
      operationId: "deleteAdminMedia",
      summary: "Request durable media deletion",
      description:
        "ADMIN only. Referenced or actively processing assets cannot be deleted. Physical cleanup is deferred until the upload grace period ends.",
      parameters: [id],
      responses: {
        "202": ok(
          z.strictObject({
            success: z.literal(true),
            data: z.strictObject({ id: z.uuid(), status: z.enum(["DELETING", "DELETED"]) }),
          }),
        ),
        ...denied,
        ...missing,
        ...conflict,
      },
    },
    get: {
      ...base,
      operationId: "getAdminMedia",
      summary: "Get media details",
      parameters: [id],
      responses: { "200": ok(mediaDetailResponseSchema), ...denied, ...missing },
    },
    patch: {
      ...base,
      operationId: "updateAdminMediaMetadata",
      summary: "Update title or alt text",
      parameters: [id],
      requestBody: {
        required: true,
        content: json({
          type: "object",
          additionalProperties: false,
          minProperties: 1,
          properties: {
            title: { type: ["string", "null"], maxLength: 255 },
            altText: { type: ["string", "null"], maxLength: 500 },
          },
        }),
      },
      responses: {
        "200": ok(mediaDetailResponseSchema),
        ...denied,
        ...missing,
        ...conflict,
        ...bodyErrors,
      },
    },
  },
  "/api/v1/admin/media/{id}/preview": {
    get: {
      ...base,
      operationId: "getAdminMediaPreview",
      summary: "Sign a private optimized image preview",
      parameters: [
        id,
        {
          name: "variant",
          in: "query",
          schema: { ...schema(mediaVariantKindSchema), default: "THUMBNAIL" },
        },
      ],
      responses: { "200": ok(mediaPreviewResponseSchema), ...denied, ...missing, ...conflict },
    },
  },
  "/api/v1/admin/media/uploads": {
    post: {
      ...base,
      operationId: "initiateAdminMediaUpload",
      summary: "Initiate a presigned staging upload",
      description:
        "ADMIN only. Filename must match MIME type and pass the server filename safety policy.",
      requestBody: { required: true, content: json(schema(mediaCreateUploadRequestSchema)) },
      responses: {
        "201": ok(mediaCreateUploadResponseSchema),
        ...denied,
        ...bodyErrors,
        "422": error("Invalid upload"),
      },
    },
  },
  "/api/v1/admin/media/uploads/{id}/complete": {
    post: {
      ...base,
      operationId: "completeAdminMediaUpload",
      summary: "Verify and complete an owned upload",
      parameters: [id],
      responses: {
        "200": ok(mediaCompleteUploadResponseSchema),
        ...denied,
        ...missing,
        ...conflict,
        "422": error("Invalid upload content"),
      },
    },
  },
};
