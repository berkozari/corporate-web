import { z } from "zod";

const nullableText = (limit: number) =>
  z
    .string()
    .trim()
    .max(limit)
    .transform((value) => value || null)
    .nullable()
    .optional();

export const mediaMetadataSchema = z
  .strictObject({
    title: nullableText(255),
    altText: nullableText(500),
  })
  .refine((data) => data.title !== undefined || data.altText !== undefined, {
    message: "At least one metadata field is required",
  });

export type MediaMetadataInput = z.input<typeof mediaMetadataSchema>;

export const imageDimensionsSchema = z.strictObject({
  width: z.number().int().positive().max(2147483647),
  height: z.number().int().positive().max(2147483647),
});
