import { z } from "zod";

import { paginationMetaSchema, validationIssueSchema } from "@corporate-web/contracts";

const healthFields = {
  status: z.literal("ok"),
  service: z.string(),
  version: z.string(),
  timestamp: z.iso.datetime(),
  uptime: z.number().nonnegative(),
};

export const healthResponseSchema = z.object({
  success: z.literal(true),
  data: z.object(healthFields),
});

export const livenessResponseSchema = z.object({
  success: z.literal(true),
  data: z.looseObject({
    status: healthFields.status,
    service: healthFields.service.optional(),
    version: healthFields.version.optional(),
    timestamp: healthFields.timestamp.optional(),
    uptime: healthFields.uptime.optional(),
  }),
});

export const documentedErrorResponseSchema = z.strictObject({
  success: z.literal(false),
  error: z.strictObject({
    code: z.string(),
    message: z.string(),
    requestId: z.uuid().optional(),
    details: z.array(validationIssueSchema).optional(),
  }),
});

function toOpenApiSchema(schema: z.ZodType) {
  const result = z.toJSONSchema(schema);

  delete result.$schema;

  return result;
}

export const openApiSchemas = {
  ReadinessResponse: toOpenApiSchema(
    z.strictObject({
      success: z.literal(true),
      data: z.strictObject({
        status: z.literal("ready"),
      }),
    }),
  ),

  HealthResponse: toOpenApiSchema(healthResponseSchema),

  LivenessResponse: toOpenApiSchema(livenessResponseSchema),

  ErrorResponse: toOpenApiSchema(documentedErrorResponseSchema),

  ValidationIssue: toOpenApiSchema(validationIssueSchema),

  PaginationMeta: toOpenApiSchema(paginationMetaSchema),

  SuccessResponse: {
    type: "object",
    required: ["success", "data"],
    properties: {
      success: { const: true },
      data: {},
    },
  },

  PaginatedResponse: {
    type: "object",
    required: ["success", "data", "meta"],
    properties: {
      success: { const: true },
      data: {
        type: "array",
        items: {},
      },
      meta: {
        type: "object",
        required: ["pagination"],
        properties: {
          pagination: {
            $ref: "#/components/schemas/PaginationMeta",
          },
        },
      },
    },
  },
};
