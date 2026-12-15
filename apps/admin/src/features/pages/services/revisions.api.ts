import { corporateImportSchema } from "@corporate-web/contracts";
import { z } from "zod";
import {
  pageIdParamsSchema,
  revisionResponseSchema,
  revisionReplaceSchema,
  revisionTransitionSchema,
  revisionPublishSchema,
  revisionScheduleSchema,
  revisionHistoryQuerySchema,
  revisionHistoryResponseSchema,
  revisionRestoreSchema,
  revisionArchiveSchema,
  revisionArchiveResponseSchema,
  revisionUnpublishSchema,
  revisionUnpublishResponseSchema,
  previewIssueSchema,
  previewIssueResponseSchema,
  previewRevokeParamsSchema,
  publicationExecutionResponseSchema,
} from "@corporate-web/contracts";
import { authenticatedRequest } from "@/services/api/authenticated-api";
import { ApiError } from "@/services/api/api-error";
import { pageKeys } from "./pages.api";

const base = (id: string) => `/admin/pages/${pageIdParamsSchema.parse({ id }).id}/revisions`;
export const revisionKeys = {
  workspace: (scope: string, id: string) =>
    [...pageKeys.root(scope), "publishing-workspace", id] as const,
};
async function optional<T>(request: Promise<T>): Promise<T | null> {
  try {
    return await request;
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) return null;
    throw error;
  }
}
export const getWorkingRevision = (id: string, signal?: AbortSignal) =>
  optional(
    authenticatedRequest(`${base(id)}/working`, revisionResponseSchema, {
      ...(signal ? { signal } : {}),
    }),
  );
export const getLatestRevision = (id: string, signal?: AbortSignal) =>
  optional(
    authenticatedRequest(`${base(id)}/published/latest`, revisionResponseSchema, {
      ...(signal ? { signal } : {}),
    }),
  );
export const getRevisionExecution = (id: string, signal?: AbortSignal) =>
  optional(
    authenticatedRequest(`${base(id)}/working/execution`, publicationExecutionResponseSchema, {
      ...(signal ? { signal } : {}),
    }),
  );
export const getRevisionHistory = (id: string, beforeNumber?: number, signal?: AbortSignal) =>
  authenticatedRequest(`${base(id)}/history`, revisionHistoryResponseSchema, {
    params: revisionHistoryQuerySchema.parse({
      limit: 20,
      ...(beforeNumber === undefined ? {} : { beforeNumber }),
    }),
    ...(signal ? { signal } : {}),
  });
export const createRevision = (id: string) =>
  authenticatedRequest(`${base(id)}/working`, revisionResponseSchema, { method: "POST", data: {} });
export const replaceRevision = (id: string, input: unknown) =>
  authenticatedRequest(`${base(id)}/working`, revisionResponseSchema, {
    method: "PUT",
    data: revisionReplaceSchema.parse(input),
  });
export const transitionRevision = (id: string, input: unknown) =>
  authenticatedRequest(`${base(id)}/working/transition`, revisionResponseSchema, {
    method: "POST",
    data: revisionTransitionSchema.parse(input),
  });
export const publishRevision = (id: string, input: unknown) =>
  authenticatedRequest(`${base(id)}/working/publish`, revisionResponseSchema, {
    method: "POST",
    data: revisionPublishSchema.parse(input),
  });
export const scheduleRevision = (id: string, input: unknown) =>
  authenticatedRequest(`${base(id)}/working/schedule`, revisionResponseSchema, {
    method: "POST",
    data: revisionScheduleSchema.parse(input),
  });
export const cancelRevisionSchedule = (id: string, input: unknown) =>
  authenticatedRequest(`${base(id)}/working/cancel-schedule`, revisionResponseSchema, {
    method: "POST",
    data: revisionPublishSchema.parse(input),
  });
export const retryRevisionSchedule = (id: string, input: unknown) =>
  authenticatedRequest(`${base(id)}/working/retry-schedule`, revisionResponseSchema, {
    method: "POST",
    data: revisionScheduleSchema.parse(input),
  });
export const restoreRevision = (id: string, input: unknown) =>
  authenticatedRequest(`${base(id)}/restore`, revisionResponseSchema, {
    method: "POST",
    data: revisionRestoreSchema.parse(input),
  });
export const archiveRevision = (id: string, input: unknown) =>
  authenticatedRequest(`${base(id)}/working/archive`, revisionArchiveResponseSchema, {
    method: "POST",
    data: revisionArchiveSchema.parse(input),
  });
export const unpublishRevision = (id: string, input: unknown) =>
  authenticatedRequest(`${base(id)}/published/unpublish`, revisionUnpublishResponseSchema, {
    method: "POST",
    data: revisionUnpublishSchema.parse(input),
  });
export const issueRevisionPreview = (id: string, input: unknown) =>
  authenticatedRequest(`${base(id)}/working/preview-tokens`, previewIssueResponseSchema, {
    method: "POST",
    data: previewIssueSchema.parse(input),
  });
export const revokeRevisionPreview = (id: string, tokenId: string) =>
  authenticatedRequest(
    `${base(id)}/working/preview-tokens/${previewRevokeParamsSchema.parse({ id, tokenId }).tokenId}`,
    z.undefined(),
    { method: "DELETE" },
  );
export const importCorporateRevision = (id: string, input: unknown) =>
  authenticatedRequest(`${base(id)}/working/import-corporate`, revisionResponseSchema, {
    method: "POST",
    data: corporateImportSchema.parse(input),
  });
