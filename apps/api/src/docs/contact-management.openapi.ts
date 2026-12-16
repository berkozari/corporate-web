import { z } from "zod";
import {
  contactManagementListResponseSchema,
  contactManagementDetailResponseSchema,
  contactManagementNoteResponseSchema,
  contactManagementNotesResponseSchema,
  contactManagementEventsResponseSchema,
  contactStatusCommandSchema,
  createContactNoteSchema,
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
  response: z.ZodType,
  parameters: object[],
  body?: z.ZodType,
  code = "200",
) {
  return {
    tags: ["Contact Management"],
    operationId,
    summary,
    description:
      "ADMIN only. Private personal data; no public read access. Reads require contact-submissions:read; status and note writes require their additional dedicated permission.",
    security: [{ BearerAuth: [] }],
    parameters,
    ...(body ? { requestBody: { required: true, content: json(body, "input") } } : {}),
    responses: {
      [code]: {
        description: "Success",
        headers: { "Cache-Control": { schema: { type: "string", const: "private, no-store" } } },
        content: json(response),
      },
      ...errors,
    },
  };
}
const base = "/api/v1/admin/contact-submissions";
export const contactManagementPaths = {
  [base]: {
    get: operation(
      "listContactSubmissions",
      "List contact summaries",
      contactManagementListResponseSchema,
      [
        ...paging,
        {
          name: "status",
          in: "query",
          schema: { type: "string", enum: ["NEW", "IN_PROGRESS", "RESOLVED", "SPAM", "ARCHIVED"] },
        },
        { name: "locale", in: "query", schema: { type: "string", enum: ["en", "tr"] } },
      ],
    ),
  },
  [`${base}/{id}`]: {
    get: operation(
      "getContactSubmission",
      "Read a private contact inquiry",
      contactManagementDetailResponseSchema,
      [id],
    ),
  },
  [`${base}/{id}/status`]: {
    patch: operation(
      "changeContactSubmissionStatus",
      "Transition status with expected version and atomic event",
      contactManagementDetailResponseSchema,
      [id],
      contactStatusCommandSchema,
    ),
  },
  [`${base}/{id}/notes`]: {
    get: operation(
      "listContactSubmissionNotes",
      "List private append-only notes",
      contactManagementNotesResponseSchema,
      [id, ...paging],
    ),
    post: operation(
      "addContactSubmissionNote",
      "Append a private staff note",
      contactManagementNoteResponseSchema,
      [id],
      createContactNoteSchema,
      "201",
    ),
  },
  [`${base}/{id}/events`]: {
    get: operation(
      "listContactSubmissionEvents",
      "List status history by descending version",
      contactManagementEventsResponseSchema,
      [id, ...paging],
    ),
  },
};
