import { z } from "zod";
import {
  createCaseStudySchema,
  updateCaseStudySchema,
  caseStudyDetailResponseSchema,
  caseStudyListResponseSchema,
  caseStudyTranslationInputSchema,
  caseStudyTranslationListResponseSchema,
  caseStudyTranslationResponseSchema,
  caseStudyMediaSchema,
  caseStudyMediaResponseSchema,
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
    tags: ["Case Studies"],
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
  query("projectId", { type: "string", format: "uuid" }),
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
export const caseStudyPaths = {
  "/api/v1/admin/case-studies": {
    get: operation(
      "listCaseStudies",
      "List editorial case-studies",
      "case-studies:read",
      list,
      caseStudyListResponseSchema,
    ),
    post: operation(
      "createCaseStudy",
      "Create an editorial caseStudy",
      "case-studies:create",
      [],
      caseStudyDetailResponseSchema,
      createCaseStudySchema,
      "201",
    ),
  },
  "/api/v1/admin/case-studies/{id}": {
    get: operation(
      "getCaseStudy",
      "Get caseStudy detail",
      "case-studies:read",
      [id],
      caseStudyDetailResponseSchema,
    ),
    patch: operation(
      "updateCaseStudy",
      "Patch editorial caseStudy fields",
      "case-studies:update",
      [id],
      caseStudyDetailResponseSchema,
      updateCaseStudySchema,
    ),
    delete: operation(
      "deleteCaseStudy",
      "Delete caseStudy, translations and cover reference",
      "case-studies:delete",
      [id],
      undefined,
      undefined,
      "204",
    ),
  },
  "/api/v1/admin/case-studies/{id}/translations": {
    get: operation(
      "listCaseStudyTranslations",
      "List caseStudy translations",
      "case-studies:read",
      [id],
      caseStudyTranslationListResponseSchema,
    ),
  },
  "/api/v1/admin/case-studies/{id}/translations/{locale}": {
    get: operation(
      "getCaseStudyTranslation",
      "Get Turkish caseStudy translation",
      "case-studies:read",
      [id, locale],
      caseStudyTranslationResponseSchema,
    ),
    put: operation(
      "putCaseStudyTranslation",
      "Create or replace Turkish caseStudy translation",
      "case-studies:update",
      [id, locale],
      caseStudyTranslationResponseSchema,
      caseStudyTranslationInputSchema,
    ),
    delete: operation(
      "deleteCaseStudyTranslation",
      "Delete Turkish caseStudy translation",
      "case-studies:update",
      [id, locale],
      undefined,
      undefined,
      "204",
    ),
  },
  "/api/v1/admin/case-studies/{id}/media": {
    get: operation(
      "getCaseStudyMedia",
      "Get caseStudy cover image reference",
      "case-studies:read",
      [id],
      caseStudyMediaResponseSchema,
    ),
    patch: operation(
      "updateCaseStudyMedia",
      "Set or clear caseStudy cover image reference",
      "case-studies:update",
      [id],
      caseStudyMediaResponseSchema,
      caseStudyMediaSchema,
    ),
  },
};
