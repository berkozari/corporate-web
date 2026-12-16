import { z } from "zod";
import {
  publicJobApplicationSchema,
  jobApplicationAcceptedSchema,
  jobApplicationListResponseSchema,
  jobApplicationDetailResponseSchema,
  jobApplicationStatusCommandSchema,
  jobApplicationNotesResponseSchema,
  jobApplicationNoteResponseSchema,
  jobApplicationNoteInputSchema,
  jobApplicationEventsResponseSchema,
} from "@corporate-web/contracts";
function json(input: z.ZodType, io: "input" | "output" = "output") {
  const schema = z.toJSONSchema(input, { io });
  delete schema.$schema;
  return { "application/json": { schema } };
}
const id = { name: "id", in: "path", required: true, schema: { type: "string", format: "uuid" } };
const paging = [
  { name: "page", in: "query", schema: { type: "integer", minimum: 1, maximum: 1000, default: 1 } },
  { name: "limit", in: "query", schema: { type: "integer", minimum: 1, maximum: 50, default: 20 } },
];
const errors = Object.fromEntries(
  [400, 401, 403, 404, 409, 413, 415, 429, 500, 503].map((status) => [
    String(status),
    {
      description: `HTTP ${status}`,
      content: { "application/json": { schema: { $ref: "#/components/schemas/ErrorResponse" } } },
      ...([429, 503].includes(status)
        ? { headers: { "Retry-After": { schema: { type: "integer" } } } }
        : {}),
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
    tags: ["Job Applications"],
    operationId,
    summary,
    description: isPublic
      ? "Uncompressed JSON up to 8 MiB, canonical base64 PDF up to 5 MiB, configured privacy notice, open bilingual job. All uploaded files remain quarantined until trusted scanning; acceptance does not imply a clean document."
      : "ADMIN only. CV downloads require dedicated permission and CLEAN scan metadata. No public document links.",
    security: isPublic ? [] : [{ BearerAuth: [] }],
    parameters,
    ...(body ? { requestBody: { required: true, content: json(body, "input") } } : {}),
    responses: {
      [code]: {
        description: "Success",
        content: response
          ? json(response)
          : { "application/pdf": { schema: { type: "string", format: "binary" } } },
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
const base = "/api/v1/admin/job-applications";
export const jobApplicationPaths = {
  "/api/v1/public/job-applications": {
    post: operation(
      "submitJobApplication",
      "Submit private job application with quarantined PDF",
      jobApplicationAcceptedSchema,
      [],
      publicJobApplicationSchema,
      "201",
      true,
    ),
  },
  [base]: {
    get: operation(
      "listJobApplications",
      "List private application summaries",
      jobApplicationListResponseSchema,
      [
        ...paging,
        { name: "jobId", in: "query", schema: { type: "string", format: "uuid" } },
        { name: "locale", in: "query", schema: { type: "string", enum: ["en", "tr"] } },
        {
          name: "status",
          in: "query",
          schema: {
            type: "string",
            enum: [
              "NEW",
              "UNDER_REVIEW",
              "SHORTLISTED",
              "INTERVIEW",
              "HIRED",
              "REJECTED",
              "WITHDRAWN",
            ],
          },
        },
      ],
    ),
  },
  [`${base}/{id}`]: {
    get: operation(
      "getJobApplication",
      "Read private application detail",
      jobApplicationDetailResponseSchema,
      [id],
    ),
  },
  [`${base}/{id}/status`]: {
    patch: operation(
      "changeJobApplicationStatus",
      "Change application status using expected version",
      jobApplicationDetailResponseSchema,
      [id],
      jobApplicationStatusCommandSchema,
    ),
  },
  [`${base}/{id}/notes`]: {
    get: operation(
      "listJobApplicationNotes",
      "List internal notes",
      jobApplicationNotesResponseSchema,
      [id, ...paging],
    ),
    post: operation(
      "addJobApplicationNote",
      "Append internal note",
      jobApplicationNoteResponseSchema,
      [id],
      jobApplicationNoteInputSchema,
      "201",
    ),
  },
  [`${base}/{id}/events`]: {
    get: operation(
      "listJobApplicationEvents",
      "List status events",
      jobApplicationEventsResponseSchema,
      [id, ...paging],
    ),
  },
  [`${base}/{id}/cv`]: {
    get: operation(
      "downloadJobApplicationCv",
      "Download authorized scanned CV as attachment",
      null,
      [id],
    ),
  },
};
