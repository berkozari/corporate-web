import { z } from "zod";
import {
  createJobOpeningSchema,
  replaceJobOpeningSchema,
  replaceJobOpeningTranslationSchema,
  jobOpeningVersionSchema,
  jobOpeningStatusCommandSchema,
  jobOpeningAdminListResponseSchema,
  jobOpeningAdminDetailResponseSchema,
  publicJobOpeningListResponseSchema,
  publicJobOpeningDetailResponseSchema,
} from "@corporate-web/contracts";
function json(input: z.ZodType, io: "input" | "output" = "output") {
  const schema = z.toJSONSchema(input, { io });
  delete schema.$schema;
  return { "application/json": { schema } };
}
const id = { name: "id", in: "path", required: true, schema: { type: "string", format: "uuid" } };
const locale = { name: "locale", required: true, schema: { type: "string", enum: ["en", "tr"] } };
const paging = [
  { name: "page", in: "query", schema: { type: "integer", minimum: 1, maximum: 1000, default: 1 } },
  { name: "limit", in: "query", schema: { type: "integer", minimum: 1, maximum: 50, default: 20 } },
];
const filters = [
  {
    name: "employmentType",
    in: "query",
    schema: {
      type: "string",
      enum: ["FULL_TIME", "PART_TIME", "CONTRACT", "INTERNSHIP", "TEMPORARY"],
    },
  },
  {
    name: "workplaceType",
    in: "query",
    schema: { type: "string", enum: ["ON_SITE", "HYBRID", "REMOTE"] },
  },
];
const errors = Object.fromEntries(
  [400, 401, 403, 404, 409, 413, 429, 500, 503].map((status) => [
    String(status),
    {
      description: `HTTP ${status}`,
      content: { "application/json": { schema: { $ref: "#/components/schemas/ErrorResponse" } } },
      ...(status === 429 ? { headers: { "Retry-After": { schema: { type: "integer" } } } } : {}),
    },
  ]),
);
function operation(
  operationId: string,
  summary: string,
  response: z.ZodType | null,
  parameters: object[],
  body?: z.ZodType,
  code = "200",
  isPublic = false,
) {
  return {
    tags: ["Job Openings"],
    operationId,
    summary,
    description: isPublic
      ? "Published bilingual jobs only; expired jobs are excluded. No locale fallback."
      : "ADMIN only. Writes require the dedicated permission and read access. Draft edits and lifecycle commands use optimistic concurrency.",
    security: isPublic ? [] : [{ BearerAuth: [] }],
    parameters,
    ...(body ? { requestBody: { required: true, content: json(body, "input") } } : {}),
    responses: {
      [code]: {
        description: "Success",
        ...(response ? { content: json(response) } : {}),
        headers: {
          "Cache-Control": {
            schema: { type: "string", const: isPublic ? "no-store" : "private, no-store" },
          },
        },
      },
      ...errors,
    },
  };
}
const base = "/api/v1/admin/job-openings";
const pub = "/api/v1/public/job-openings";
export const jobOpeningPaths = {
  [base]: {
    get: operation("listJobOpenings", "List job openings", jobOpeningAdminListResponseSchema, [
      ...paging,
      ...filters,
      {
        name: "status",
        in: "query",
        schema: { type: "string", enum: ["DRAFT", "PUBLISHED", "CLOSED", "ARCHIVED"] },
      },
    ]),
    post: operation(
      "createJobOpening",
      "Create a draft job",
      jobOpeningAdminDetailResponseSchema,
      [],
      createJobOpeningSchema,
      "201",
    ),
  },
  [`${base}/{id}`]: {
    get: operation(
      "getJobOpening",
      "Read bilingual job detail",
      jobOpeningAdminDetailResponseSchema,
      [id],
    ),
    put: operation(
      "replaceJobOpening",
      "Replace English draft and shared fields",
      jobOpeningAdminDetailResponseSchema,
      [id],
      replaceJobOpeningSchema,
    ),
    delete: operation(
      "deleteJobOpening",
      "Delete a draft without applications",
      null,
      [id],
      jobOpeningVersionSchema,
      "204",
    ),
  },
  [`${base}/{id}/translations/tr`]: {
    put: operation(
      "replaceJobOpeningTranslation",
      "Replace Turkish draft translation",
      jobOpeningAdminDetailResponseSchema,
      [id],
      replaceJobOpeningTranslationSchema,
    ),
    delete: operation(
      "deleteJobOpeningTranslation",
      "Remove Turkish draft translation",
      jobOpeningAdminDetailResponseSchema,
      [id],
      jobOpeningVersionSchema,
    ),
  },
  [`${base}/{id}/status`]: {
    patch: operation(
      "changeJobOpeningStatus",
      "Transition job status with expected version",
      jobOpeningAdminDetailResponseSchema,
      [id],
      jobOpeningStatusCommandSchema,
    ),
  },
  [pub]: {
    get: operation(
      "listPublicJobOpenings",
      "List open localized jobs",
      publicJobOpeningListResponseSchema,
      [...paging, ...filters, { ...locale, in: "query" }],
      undefined,
      "200",
      true,
    ),
  },
  [`${pub}/{locale}/{slug}`]: {
    get: operation(
      "getPublicJobOpening",
      "Read open localized job",
      publicJobOpeningDetailResponseSchema,
      [
        { ...locale, in: "path" },
        { name: "slug", in: "path", required: true, schema: { type: "string", maxLength: 150 } },
      ],
      undefined,
      "200",
      true,
    ),
  },
};
