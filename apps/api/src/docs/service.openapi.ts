import { z } from "zod";
import {
  createServiceSchema,
  updateServiceSchema,
  serviceDetailResponseSchema,
  serviceListResponseSchema,
  serviceTranslationInputSchema,
  serviceTranslationListResponseSchema,
  serviceTranslationResponseSchema,
  serviceMediaSchema,
  serviceMediaResponseSchema,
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
    tags: ["Services"],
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
      "409": error("Slug or media state conflict"),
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
  query("isVisible", { type: "boolean" }),
  query("isFeatured", { type: "boolean" }),
  query("sortBy", {
    type: "string",
    enum: ["position", "title", "slug", "createdAt", "updatedAt"],
    default: "position",
  }),
  query("sortOrder", { type: "string", enum: ["asc", "desc"], default: "asc" }),
];
export const servicePaths = {
  "/api/v1/admin/services": {
    get: operation(
      "listServices",
      "List editorial services",
      "services:read",
      list,
      serviceListResponseSchema,
    ),
    post: operation(
      "createService",
      "Create an editorial service",
      "services:create",
      [],
      serviceDetailResponseSchema,
      createServiceSchema,
      "201",
    ),
  },
  "/api/v1/admin/services/{id}": {
    get: operation(
      "getService",
      "Get service detail",
      "services:read",
      [id],
      serviceDetailResponseSchema,
    ),
    patch: operation(
      "updateService",
      "Patch editorial service fields",
      "services:update",
      [id],
      serviceDetailResponseSchema,
      updateServiceSchema,
    ),
    delete: operation(
      "deleteService",
      "Delete service, translations and cover reference",
      "services:delete",
      [id],
      undefined,
      undefined,
      "204",
    ),
  },
  "/api/v1/admin/services/{id}/translations": {
    get: operation(
      "listServiceTranslations",
      "List service translations",
      "services:read",
      [id],
      serviceTranslationListResponseSchema,
    ),
  },
  "/api/v1/admin/services/{id}/translations/{locale}": {
    get: operation(
      "getServiceTranslation",
      "Get Turkish service translation",
      "services:read",
      [id, locale],
      serviceTranslationResponseSchema,
    ),
    put: operation(
      "putServiceTranslation",
      "Create or replace Turkish service translation",
      "services:update",
      [id, locale],
      serviceTranslationResponseSchema,
      serviceTranslationInputSchema,
    ),
    delete: operation(
      "deleteServiceTranslation",
      "Delete Turkish service translation",
      "services:update",
      [id, locale],
      undefined,
      undefined,
      "204",
    ),
  },
  "/api/v1/admin/services/{id}/media": {
    get: operation(
      "getServiceMedia",
      "Get service cover image reference",
      "services:read",
      [id],
      serviceMediaResponseSchema,
    ),
    patch: operation(
      "updateServiceMedia",
      "Set or clear service cover image reference",
      "services:update",
      [id],
      serviceMediaResponseSchema,
      serviceMediaSchema,
    ),
  },
};
