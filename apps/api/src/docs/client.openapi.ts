import { z } from "zod";
import {
  createClientSchema,
  updateClientSchema,
  clientDetailResponseSchema,
  clientListResponseSchema,
  clientTranslationInputSchema,
  clientTranslationListResponseSchema,
  clientTranslationResponseSchema,
  clientMediaSchema,
  clientMediaResponseSchema,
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
    tags: ["Clients"],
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
      "409": error("Media or relation conflict"),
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
    enum: ["position", "name", "createdAt", "updatedAt"],
    default: "position",
  }),
  query("sortOrder", { type: "string", enum: ["asc", "desc"], default: "asc" }),
];
export const clientPaths = {
  "/api/v1/admin/clients": {
    get: operation(
      "listClients",
      "List editorial clients",
      "clients:read",
      list,
      clientListResponseSchema,
    ),
    post: operation(
      "createClient",
      "Create an editorial client",
      "clients:create",
      [],
      clientDetailResponseSchema,
      createClientSchema,
      "201",
    ),
  },
  "/api/v1/admin/clients/{id}": {
    get: operation(
      "getClient",
      "Get client detail",
      "clients:read",
      [id],
      clientDetailResponseSchema,
    ),
    patch: operation(
      "updateClient",
      "Patch editorial client fields",
      "clients:update",
      [id],
      clientDetailResponseSchema,
      updateClientSchema,
    ),
    delete: operation(
      "deleteClient",
      "Delete client, translations and logo reference",
      "clients:delete",
      [id],
      undefined,
      undefined,
      "204",
    ),
  },
  "/api/v1/admin/clients/{id}/translations": {
    get: operation(
      "listClientTranslations",
      "List client translations",
      "clients:read",
      [id],
      clientTranslationListResponseSchema,
    ),
  },
  "/api/v1/admin/clients/{id}/translations/{locale}": {
    get: operation(
      "getClientTranslation",
      "Get Turkish client translation",
      "clients:read",
      [id, locale],
      clientTranslationResponseSchema,
    ),
    put: operation(
      "putClientTranslation",
      "Create or replace Turkish client translation",
      "clients:update",
      [id, locale],
      clientTranslationResponseSchema,
      clientTranslationInputSchema,
    ),
    delete: operation(
      "deleteClientTranslation",
      "Delete Turkish client translation",
      "clients:update",
      [id, locale],
      undefined,
      undefined,
      "204",
    ),
  },
  "/api/v1/admin/clients/{id}/media": {
    get: operation(
      "getClientMedia",
      "Get client logo reference",
      "clients:read",
      [id],
      clientMediaResponseSchema,
    ),
    patch: operation(
      "updateClientMedia",
      "Set or clear client logo reference",
      "clients:update",
      [id],
      clientMediaResponseSchema,
      clientMediaSchema,
    ),
  },
};
