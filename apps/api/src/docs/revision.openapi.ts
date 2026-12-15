import { corporateImportSchema } from "@corporate-web/contracts";
import {
  revisionHistoryResponseSchema,
  revisionRestoreSchema,
  revisionArchiveSchema,
  revisionArchiveResponseSchema,
  revisionUnpublishSchema,
  revisionUnpublishResponseSchema,
} from "@corporate-web/contracts";
import { publicationExecutionResponseSchema } from "@corporate-web/contracts";
import { revisionScheduleSchema } from "@corporate-web/contracts";
import { revisionPreviewPaths } from "./revision-preview.openapi.js";
import { revisionPublishSchema } from "@corporate-web/contracts";
import { z } from "zod";
import {
  revisionResponseSchema,
  revisionReplaceSchema,
  revisionTransitionSchema,
} from "@corporate-web/contracts";
function schema(input: z.ZodType) {
  const result = z.toJSONSchema(input);
  delete result.$schema;
  return result;
}
function json(input: object) {
  return { "application/json": { schema: input } };
}
const result = { description: "Working revision", content: json(schema(revisionResponseSchema)) };
const error = (description: string) => ({
  description,
  content: json({ $ref: "#/components/schemas/ErrorResponse" }),
});
const errors = {
  "400": error("Invalid request or snapshot"),
  "401": error("Authentication required"),
  "403": error("Insufficient permissions"),
  "404": error("Page or working revision not found"),
  "409": error("Revision, readiness or media conflict"),
  "413": error("Payload too large"),
  "415": error("Unsupported media type"),
  "429": error("Rate limit exceeded"),
  "500": error("Unexpected server error"),
  "503": error("Required dependency unavailable"),
};
const base = {
  tags: ["Pages"],
  security: [{ BearerAuth: [] }],
  parameters: [
    { name: "id", in: "path", required: true, schema: { type: "string", format: "uuid" } },
  ],
};
const body = (input: z.ZodType) => ({ required: true, content: json(schema(input)) });
export const revisionPaths = {
  "/api/v1/admin/pages/{id}/revisions/working/import-corporate": {
    post: {
      ...base,
      operationId: "importCorporateContentIntoRevision",
      summary: "Append a bilingual corporate snapshot to a saved draft",
      description:
        "Requires pages:update and the selected module read permission. Select up to ten visible records from one module, optionally featured only. Both locales and valid block/media data are required. Appends independent blocks; does not publish. Existing revision version is checked atomically.",
      requestBody: body(corporateImportSchema),
      responses: { "200": result, ...errors },
    },
  },
  "/api/v1/admin/pages/{id}/revisions/history": {
    get: {
      ...base,
      operationId: "listPageRevisionHistory",
      summary: "List revision history",
      description:
        "Requires pages:read. Includes imported baselines and archived drafts; metadata only.",
      parameters: [
        ...base.parameters,
        {
          name: "beforeNumber",
          in: "query",
          required: false,
          schema: { type: "integer", minimum: 1 },
        },
        {
          name: "limit",
          in: "query",
          required: false,
          schema: { type: "integer", minimum: 1, maximum: 50, default: 20 },
        },
      ],
      responses: {
        "200": {
          description: "Revision history",
          content: json(schema(revisionHistoryResponseSchema)),
        },
        ...errors,
      },
    },
  },
  "/api/v1/admin/pages/{id}/revisions/restore": {
    post: {
      ...base,
      operationId: "restorePageRevisionDraft",
      summary: "Restore a published revision as a new draft",
      description:
        "Requires pages:publish. Historical workflow snapshot remains immutable and the new draft requires review and approval. No active working revision may exist.",
      requestBody: body(revisionRestoreSchema),
      responses: { "201": result, ...errors },
    },
  },
  "/api/v1/admin/pages/{id}/revisions/working/archive": {
    post: {
      ...base,
      operationId: "archiveWorkingPageRevision",
      summary: "Archive a working draft",
      description:
        "Requires pages:publish and the current draft version. Keeps snapshot and media pins; invalidates preview grants. Cancel a schedule and reopen a revision first.",
      requestBody: body(revisionArchiveSchema),
      responses: {
        "200": {
          description: "Archived revision",
          content: json(schema(revisionArchiveResponseSchema)),
        },
        ...errors,
      },
    },
  },
  "/api/v1/admin/pages/{id}/revisions/published/unpublish": {
    post: {
      ...base,
      operationId: "unpublishWorkflowPage",
      summary: "Unpublish the current workflow publication",
      description:
        "Requires pages:publish, current published revision ID and version, and no active draft. Removes both locales from public access without rewriting historical snapshots.",
      requestBody: body(revisionUnpublishSchema),
      responses: {
        "200": {
          description: "Unpublished page",
          content: json(schema(revisionUnpublishResponseSchema)),
        },
        ...errors,
      },
    },
  },

  "/api/v1/admin/pages/{id}/revisions/working/execution": {
    get: {
      ...base,
      operationId: "getWorkingRevisionExecution",
      summary: "Inspect scheduled publication execution",
      description:
        "Requires pages:read. Returns durable dispatch and execution metadata for the current schedule. A blocked timestamp indicates intervention required.",
      responses: {
        "200": {
          description: "Schedule execution status",
          content: json(schema(publicationExecutionResponseSchema)),
        },
        ...errors,
      },
    },
  },
  "/api/v1/admin/pages/{id}/revisions/working/retry-schedule": {
    post: {
      ...base,
      operationId: "retryWorkingRevisionSchedule",
      summary: "Recover a blocked schedule",
      description:
        "Requires pages:publish. Revalidates the current blocked generation and atomically cancels and reschedules the approved snapshot with a fresh generation and budget. Supply a future timestamp.",
      requestBody: body(revisionScheduleSchema),
      responses: { "200": result, ...errors },
    },
  },
  "/api/v1/admin/pages/{id}/revisions/working/schedule": {
    post: {
      ...base,
      operationId: "scheduleWorkingPageRevision",
      summary: "Schedule approved revision publication",
      description:
        "Requires pages:publish and the current approved revision version. Supply an explicit UTC timestamp or offset, 1 second to 365 days ahead. Saves the schedule in PostgreSQL; the publishing worker dispatches it asynchronously.",
      requestBody: body(revisionScheduleSchema),
      responses: { "200": result, ...errors },
    },
  },
  "/api/v1/admin/pages/{id}/revisions/working/cancel-schedule": {
    post: {
      ...base,
      operationId: "cancelWorkingPageRevisionSchedule",
      summary: "Cancel scheduled revision publication",
      description:
        "Requires pages:publish and the current scheduled revision version. Clears the scheduled timestamp and returns to APPROVED; stale queued jobs cannot publish.",
      requestBody: body(revisionPublishSchema),
      responses: { "200": result, ...errors },
    },
  },

  ...revisionPreviewPaths,
  "/api/v1/admin/pages/{id}/revisions/working": {
    get: {
      ...base,
      operationId: "getWorkingPageRevision",
      summary: "Get working page revision",
      description: "Requires pages:read. Imported baselines are excluded.",
      responses: { "200": result, ...errors },
    },
    post: {
      ...base,
      operationId: "createWorkingPageRevision",
      summary: "Capture a new working draft",
      description:
        "Requires pages:update. Captures current legacy content; does not publish or modify the live page.",
      requestBody: {
        required: false,
        content: json({ type: "object", additionalProperties: false, maxProperties: 0 }),
      },
      responses: { "201": result, ...errors },
    },
    put: {
      ...base,
      operationId: "replaceWorkingPageRevision",
      summary: "Replace draft snapshot",
      description:
        "Requires pages:update and the current revision ID and version. The registry validates block data, references and size; only DRAFT is editable.",
      requestBody: body(revisionReplaceSchema),
      responses: { "200": result, ...errors },
    },
  },
  "/api/v1/admin/pages/{id}/revisions/working/transition": {
    post: {
      ...base,
      operationId: "transitionWorkingPageRevision",
      summary: "Apply editorial workflow transition",
      description:
        "Requires pages:publish. Review and approval do not activate public content. Request changes requires a note.",
      requestBody: body(revisionTransitionSchema),
      responses: { "200": result, ...errors },
    },
  },
  "/api/v1/admin/pages/{id}/revisions/working/publish": {
    post: {
      ...base,
      operationId: "publishWorkingPageRevision",
      summary: "Publish an approved working revision atomically",
      description:
        "Requires pages:publish. Checks the expected version, source digest, readiness and media before activating the live projection. Conflicts roll back all writes.",
      requestBody: body(revisionPublishSchema),
      responses: { "200": result, ...errors },
    },
  },
  "/api/v1/admin/pages/{id}/revisions/published/latest": {
    get: {
      ...base,
      operationId: "getLatestPublishedPageRevision",
      summary: "Get latest successful workflow publication",
      description:
        "Requires pages:read. Excludes imported baselines; result may be historical after unpublish.",
      responses: { "200": result, ...errors },
    },
  },
};
