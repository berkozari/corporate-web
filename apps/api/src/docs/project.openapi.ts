import { z } from "zod";
import {
  createProjectSchema,
  updateProjectSchema,
  projectDetailResponseSchema,
  projectListResponseSchema,
  projectTranslationInputSchema,
  projectTranslationListResponseSchema,
  projectTranslationResponseSchema,
  projectMediaSchema,
  projectMediaResponseSchema,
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
    tags: ["Projects"],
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
      "409": error("Slug, relation or media state conflict"),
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
  query("clientId", { type: "string", format: "uuid" }),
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
export const projectPaths = {
  "/api/v1/admin/projects": {
    get: operation(
      "listProjects",
      "List editorial projects",
      "projects:read",
      list,
      projectListResponseSchema,
    ),
    post: operation(
      "createProject",
      "Create an editorial project",
      "projects:create",
      [],
      projectDetailResponseSchema,
      createProjectSchema,
      "201",
    ),
  },
  "/api/v1/admin/projects/{id}": {
    get: operation(
      "getProject",
      "Get project detail",
      "projects:read",
      [id],
      projectDetailResponseSchema,
    ),
    patch: operation(
      "updateProject",
      "Patch editorial project fields",
      "projects:update",
      [id],
      projectDetailResponseSchema,
      updateProjectSchema,
    ),
    delete: operation(
      "deleteProject",
      "Delete project, translations and cover reference",
      "projects:delete",
      [id],
      undefined,
      undefined,
      "204",
    ),
  },
  "/api/v1/admin/projects/{id}/translations": {
    get: operation(
      "listProjectTranslations",
      "List project translations",
      "projects:read",
      [id],
      projectTranslationListResponseSchema,
    ),
  },
  "/api/v1/admin/projects/{id}/translations/{locale}": {
    get: operation(
      "getProjectTranslation",
      "Get Turkish project translation",
      "projects:read",
      [id, locale],
      projectTranslationResponseSchema,
    ),
    put: operation(
      "putProjectTranslation",
      "Create or replace Turkish project translation",
      "projects:update",
      [id, locale],
      projectTranslationResponseSchema,
      projectTranslationInputSchema,
    ),
    delete: operation(
      "deleteProjectTranslation",
      "Delete Turkish project translation",
      "projects:update",
      [id, locale],
      undefined,
      undefined,
      "204",
    ),
  },
  "/api/v1/admin/projects/{id}/media": {
    get: operation(
      "getProjectMedia",
      "Get project cover image reference",
      "projects:read",
      [id],
      projectMediaResponseSchema,
    ),
    patch: operation(
      "updateProjectMedia",
      "Set or clear project cover image reference",
      "projects:update",
      [id],
      projectMediaResponseSchema,
      projectMediaSchema,
    ),
  },
};
