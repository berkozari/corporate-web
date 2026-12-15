import { z } from "zod";
import { revisionPublishSchema } from "./revision-content.js";
import { REVISION_STATES } from "./publishing-workflow.js";

const note = z
  .string()
  .trim()
  .min(1)
  .max(400)
  .refine((value) => !value.includes(String.fromCharCode(0)));
export const revisionRestoreSchema = z.strictObject({
  sourceRevisionId: z.uuid().refine((id) => id === id.toLowerCase()),
  note,
});
export const revisionArchiveSchema = revisionPublishSchema.extend({ note });
export const revisionUnpublishSchema = revisionPublishSchema.extend({ note });
const positiveInteger = z
  .union([z.string().regex(/^[1-9]\d*$/), z.number()])
  .pipe(z.coerce.number<string | number>().int().positive());
export const revisionHistoryQuerySchema = z.strictObject({
  beforeNumber: positiveInteger.pipe(z.number().max(2147483647)).optional(),
  limit: positiveInteger.pipe(z.number().max(50)).default(20),
});
export const revisionHistoryEntrySchema = z.strictObject({
  id: z.uuid(),
  number: z.number().int().positive(),
  state: z.enum(REVISION_STATES),
  lockVersion: z.number().int().nonnegative(),
  legacyBaseline: z.boolean(),
  archivedAt: z.iso.datetime().nullable(),
  publishedAt: z.iso.datetime().nullable(),
  createdAt: z.iso.datetime(),
});
export const revisionHistorySchema = z.strictObject({
  pageId: z.uuid(),
  pageStatus: z.enum(["DRAFT", "PUBLISHED"]),
  items: z.array(revisionHistoryEntrySchema).max(50),
  nextBeforeNumber: z.number().int().positive().nullable(),
});
export const revisionHistoryResponseSchema = z.strictObject({
  success: z.literal(true),
  data: revisionHistorySchema,
});
export const revisionArchiveResponseSchema = z.strictObject({
  success: z.literal(true),
  data: revisionHistoryEntrySchema,
});
export const revisionUnpublishResponseSchema = z.strictObject({
  success: z.literal(true),
  data: z.strictObject({ pageId: z.uuid(), status: z.literal("DRAFT"), revisionId: z.uuid() }),
});
