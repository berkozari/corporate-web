import { z } from "zod";

export const publicationExecutionSchema = z.strictObject({
  revisionId: z.uuid(),
  revisionVersion: z.number().int().positive(),
  scheduledAt: z.iso.datetime(),
  dispatchStatus: z.enum(["PENDING", "DISPATCHED"]),
  dispatchAttempts: z.number().int().nonnegative(),
  dispatchFailures: z.number().int().nonnegative(),
  dispatchErrorCode: z.string().max(40).nullable(),
  executionAttempts: z.number().int().min(0).max(3),
  executionLastAttemptAt: z.iso.datetime().nullable(),
  executionBlockedAt: z.iso.datetime().nullable(),
  executionErrorCode: z.string().max(40).nullable(),
  executionFailureKind: z.enum(["PERMANENT", "TRANSIENT"]).nullable(),
});
export const publicationExecutionResponseSchema = z.strictObject({
  success: z.literal(true),
  data: publicationExecutionSchema,
});
