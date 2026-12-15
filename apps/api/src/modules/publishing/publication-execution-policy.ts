import { AppError } from "../../utils/app-error.js";

export const MAX_EXECUTION_ATTEMPTS = 3;
export type ExecutionFailure = { kind: "PERMANENT" | "TRANSIENT"; code: string };
const permanent = new Set([
  "REVISION_CONFLICT",
  "REVISION_SOURCE_CONFLICT",
  "REVISION_PROJECTION_CONFLICT",
  "REVISION_SCHEDULER_UNAVAILABLE",
  "PAGE_TRANSLATION_NOT_READY",
  "PAGE_BLOCK_NOT_READY",
  "MEDIA_STATE_CONFLICT",
  "NOT_FOUND",
  "VALIDATION_ERROR",
  "PAYLOAD_TOO_LARGE",
]);
// Never copy arbitrary exception messages or codes to Redis or the outbox.
export function classifyPublicationFailure(error: unknown): ExecutionFailure {
  if (error instanceof AppError && typeof error.code === "string" && permanent.has(error.code))
    return { kind: "PERMANENT", code: error.code };
  return { kind: "TRANSIENT", code: "EXECUTION_FAILED" };
}
export function shouldBlockExecution(failure: ExecutionFailure, attempts: number): boolean {
  return failure.kind === "PERMANENT" || attempts >= MAX_EXECUTION_ATTEMPTS;
}
