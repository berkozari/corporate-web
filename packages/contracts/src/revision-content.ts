import { z } from "zod";
import { pageTranslationInputSchema, translationLocaleSchema } from "./page-translations.js";
import { pageBlockTypeSchema } from "./page-blocks.js";
import { REVISION_STATES } from "./publishing-workflow.js";

const uuid = z.uuid().refine((id) => id === id.toLowerCase());
const version = z.number().int().min(0).max(2147483647);
const data = z.record(z.string(), z.unknown());
export const revisionSnapshotSchema = z.strictObject({
  page: pageTranslationInputSchema,
  translations: z
    .array(pageTranslationInputSchema.extend({ locale: translationLocaleSchema }))
    .max(1),
  blocks: z
    .array(
      z.strictObject({
        sourceBlockId: uuid,
        type: pageBlockTypeSchema,
        position: z.number().int().min(0).max(99),
        schemaVersion: z.literal(1),
        isEnabled: z.boolean(),
        data,
        translations: z
          .array(
            z.strictObject({ locale: translationLocaleSchema, schemaVersion: z.literal(1), data }),
          )
          .max(1),
      }),
    )
    .max(100),
  mediaReferences: z
    .array(z.strictObject({ ownerKey: z.string().min(1).max(255), mediaAssetId: uuid }))
    .max(4002),
});
export type RevisionSnapshot = z.infer<typeof revisionSnapshotSchema>;
export const revisionDetailSchema = z.strictObject({
  id: uuid,
  pageId: uuid,
  number: z.number().int().positive(),
  state: z.enum(REVISION_STATES),
  lockVersion: version,
  snapshotVersion: z.literal(1),
  snapshot: revisionSnapshotSchema,
  scheduledAt: z.iso.datetime().nullable().optional(),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
});
export const revisionResponseSchema = z.strictObject({
  success: z.literal(true),
  data: revisionDetailSchema,
});
export const revisionReplaceSchema = z.strictObject({
  revisionId: uuid,
  expectedVersion: version,
  snapshot: revisionSnapshotSchema,
});
export const editorialActionSchema = z.enum([
  "SUBMIT_FOR_REVIEW",
  "APPROVE",
  "REQUEST_CHANGES",
  "WITHDRAW_REVIEW",
  "REOPEN",
]);
export const revisionTransitionSchema = z
  .strictObject({
    revisionId: uuid,
    expectedVersion: version,
    action: editorialActionSchema,
    note: z
      .string()
      .trim()
      .min(1)
      .max(500)
      .refine((s) => !s.includes(String.fromCharCode(0)))
      .optional(),
  })
  .refine((value) => value.action !== "REQUEST_CHANGES" || value.note !== undefined, {
    message: "A review note is required",
  });

export const revisionPublishSchema = z.strictObject({ revisionId: uuid, expectedVersion: version });
