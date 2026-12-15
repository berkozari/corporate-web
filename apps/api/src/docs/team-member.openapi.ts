import { z } from "zod";
import {
  createTeamMemberSchema,
  updateTeamMemberSchema,
  teamMemberDetailResponseSchema,
  teamMemberListResponseSchema,
  teamMemberTranslationInputSchema,
  teamMemberTranslationListResponseSchema,
  teamMemberTranslationResponseSchema,
  teamMemberMediaSchema,
  teamMemberMediaResponseSchema,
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
    tags: ["Team Members"],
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
      "409": error("Media state conflict"),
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
    enum: ["position", "name", "role", "createdAt", "updatedAt"],
    default: "position",
  }),
  query("sortOrder", { type: "string", enum: ["asc", "desc"], default: "asc" }),
];
export const teamMemberPaths = {
  "/api/v1/admin/team-members": {
    get: operation(
      "listTeamMembers",
      "List editorial team members",
      "team-members:read",
      list,
      teamMemberListResponseSchema,
    ),
    post: operation(
      "createTeamMember",
      "Create an editorial team member",
      "team-members:create",
      [],
      teamMemberDetailResponseSchema,
      createTeamMemberSchema,
      "201",
    ),
  },
  "/api/v1/admin/team-members/{id}": {
    get: operation(
      "getTeamMember",
      "Get team member detail",
      "team-members:read",
      [id],
      teamMemberDetailResponseSchema,
    ),
    patch: operation(
      "updateTeamMember",
      "Patch editorial team member fields",
      "team-members:update",
      [id],
      teamMemberDetailResponseSchema,
      updateTeamMemberSchema,
    ),
    delete: operation(
      "deleteTeamMember",
      "Delete team member, translations and photo reference",
      "team-members:delete",
      [id],
      undefined,
      undefined,
      "204",
    ),
  },
  "/api/v1/admin/team-members/{id}/translations": {
    get: operation(
      "listTeamMemberTranslations",
      "List team member translations",
      "team-members:read",
      [id],
      teamMemberTranslationListResponseSchema,
    ),
  },
  "/api/v1/admin/team-members/{id}/translations/{locale}": {
    get: operation(
      "getTeamMemberTranslation",
      "Get Turkish team member translation",
      "team-members:read",
      [id, locale],
      teamMemberTranslationResponseSchema,
    ),
    put: operation(
      "putTeamMemberTranslation",
      "Create or replace Turkish team member translation",
      "team-members:update",
      [id, locale],
      teamMemberTranslationResponseSchema,
      teamMemberTranslationInputSchema,
    ),
    delete: operation(
      "deleteTeamMemberTranslation",
      "Delete Turkish team member translation",
      "team-members:update",
      [id, locale],
      undefined,
      undefined,
      "204",
    ),
  },
  "/api/v1/admin/team-members/{id}/media": {
    get: operation(
      "getTeamMemberMedia",
      "Get team member profile photo reference",
      "team-members:read",
      [id],
      teamMemberMediaResponseSchema,
    ),
    patch: operation(
      "updateTeamMemberMedia",
      "Set or clear team member profile photo reference",
      "team-members:update",
      [id],
      teamMemberMediaResponseSchema,
      teamMemberMediaSchema,
    ),
  },
};
