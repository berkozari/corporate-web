import { z } from "zod";
import { paginatedResponseSchema } from "./pagination.js";

export const mediaStatusSchema = z.enum([
  "PENDING_UPLOAD",
  "UPLOADED",
  "PROCESSING",
  "READY",
  "FAILED",
]);
export const mediaKindSchema = z.enum(["IMAGE", "VIDEO", "AUDIO", "DOCUMENT"]);
export const mediaVariantKindSchema = z.enum(["THUMBNAIL", "MEDIUM", "LARGE"]);
export const mediaUploadMimeSchema = z.enum(["image/jpeg", "image/png", "image/webp"]);
const positiveBytes = z.number().int().positive().max(Number.MAX_SAFE_INTEGER);
const dimension = z.number().int().positive().max(2147483647);
const checksum = z.string().regex(/^[a-f0-9]{64}$/);
export const mediaIdParamsSchema = z.strictObject({ id: z.uuid() });
const queryInteger = (max: number) =>
  z
    .union([
      z.number(),
      z
        .string()
        .regex(/^[0-9]+$/)
        .transform(Number),
    ])
    .pipe(z.number().int().min(1).max(max));
export const mediaListQuerySchema = z.strictObject({
  page: queryInteger(10000).default(1),
  limit: queryInteger(100).default(20),
  search: z.string().trim().min(1).max(100).optional(),
  status: mediaStatusSchema.optional(),
  kind: mediaKindSchema.optional(),
  sortBy: z.enum(["createdAt", "updatedAt", "originalFilename"]).default("createdAt"),
  sortOrder: z.enum(["asc", "desc"]).default("desc"),
});
export const mediaMetadataRequestSchema = z
  .strictObject({
    title: z.string().trim().max(255).nullable().optional(),
    altText: z.string().trim().max(500).nullable().optional(),
  })
  .refine((value) => value.title !== undefined || value.altText !== undefined);
export const mediaPreviewQuerySchema = z.strictObject({
  variant: mediaVariantKindSchema.default("THUMBNAIL"),
});
export const mediaVariantSchema = z.strictObject({
  id: z.uuid(),
  kind: mediaVariantKindSchema,
  mimeType: z.literal("image/webp"),
  sizeBytes: positiveBytes,
  width: dimension,
  height: dimension,
  checksumSha256: checksum,
  createdAt: z.iso.datetime(),
});
export const mediaAssetSchema = z.strictObject({
  id: z.uuid(),
  originalFilename: z.string().min(1).max(255),
  kind: mediaKindSchema,
  status: mediaStatusSchema,
  mimeType: z.string().nullable(),
  sizeBytes: positiveBytes.nullable(),
  expectedMimeType: z.string(),
  expectedSizeBytes: positiveBytes,
  checksumSha256: checksum.nullable(),
  width: dimension.nullable(),
  height: dimension.nullable(),
  title: z.string().nullable(),
  altText: z.string().nullable(),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
  uploadExpiresAt: z.iso.datetime(),
  variants: z.array(mediaVariantSchema),
});
export const mediaListResponseSchema = paginatedResponseSchema(mediaAssetSchema);
export const mediaDetailResponseSchema = z.strictObject({
  success: z.literal(true),
  data: mediaAssetSchema,
});
export const mediaPreviewResponseSchema = z.strictObject({
  success: z.literal(true),
  data: z.strictObject({
    id: z.uuid(),
    variant: mediaVariantKindSchema,
    url: z.url(),
    expiresAt: z.iso.datetime(),
  }),
});
export const mediaCreateUploadRequestSchema = z.strictObject({
  originalFilename: z.string().min(1).max(255),
  mimeType: mediaUploadMimeSchema,
  sizeBytes: z
    .number()
    .int()
    .min(1)
    .max(8 * 1024 * 1024),
});
export const mediaCreateUploadResponseSchema = z.strictObject({
  success: z.literal(true),
  data: z.strictObject({
    id: z.uuid(),
    status: z.literal("PENDING_UPLOAD"),
    uploadUrl: z.url(),
    expiresAt: z.iso.datetime(),
    method: z.literal("PUT"),
    headers: z.strictObject({ "Content-Type": mediaUploadMimeSchema }),
    sizeBytes: positiveBytes,
  }),
});
export const mediaCompleteUploadResponseSchema = z.strictObject({
  success: z.literal(true),
  data: z.strictObject({
    id: z.uuid(),
    status: z.literal("UPLOADED"),
    mimeType: mediaUploadMimeSchema,
    sizeBytes: positiveBytes,
    checksumSha256: checksum,
  }),
});
export type MediaAssetData = z.infer<typeof mediaAssetSchema>;
export type MediaListQuery = z.infer<typeof mediaListQuerySchema>;
export type MediaVariantKind = z.infer<typeof mediaVariantKindSchema>;

export const mediaDeleteResponseSchema = z.strictObject({
  success: z.literal(true),
  data: z.strictObject({ id: z.uuid(), status: z.enum(["DELETING", "DELETED"]) }),
});
