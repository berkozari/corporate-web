import { z } from "zod";
import { fitsPageBlockData, isBlockLink, isBlockText } from "./block-policy.js";
export {
  PAGE_BLOCK_DATA_LIMIT,
  fitsPageBlockData,
  isBlockLink,
  isBlockText,
} from "./block-policy.js";

export const PAGE_BLOCK_REGISTRY_VERSION = 1;
export const pageBlockTypeSchema = z.enum([
  "HERO",
  "RICH_TEXT",
  "IMAGE",
  "GALLERY",
  "FEATURES",
  "CTA",
  "FAQ",
  "STATISTICS",
  "SPACER",
]);
export type PageBlockKind = z.infer<typeof pageBlockTypeSchema>;
const text = (max: number) => z.string().max(max).refine(isBlockText, "Invalid text encoding");
const heading = text(255);
const description = text(2000);
const mediaId = z.uuid().transform((value) => value.toLowerCase());
const link = z.string().max(2048).refine(isBlockLink, "Use a canonical internal path or HTTPS URL");
const button = z.strictObject({
  label: text(100).refine((value) => value.trim().length > 0),
  href: link,
});
const image = z.strictObject({ mediaId, altText: text(500), caption: text(500) });

export const heroBlockDataSchema = z.strictObject({
  title: heading,
  description,
  mediaId: mediaId.nullable(),
  button: button.nullable(),
});
export const richTextBlockDataSchema = z.strictObject({
  sections: z
    .array(
      z.strictObject({ kind: z.enum(["PARAGRAPH", "HEADING_2", "HEADING_3"]), text: text(20_000) }),
    )
    .max(50),
});
export const imageBlockDataSchema = z.strictObject({
  mediaId: mediaId.nullable(),
  altText: text(500),
  caption: text(500),
});
export const galleryBlockDataSchema = z.strictObject({
  images: z
    .array(image)
    .max(20)
    .refine(
      (items) => new Set(items.map((item) => item.mediaId)).size === items.length,
      "Duplicate gallery media",
    ),
  columns: z.union([z.literal(2), z.literal(3), z.literal(4)]),
});
export const featuresBlockDataSchema = z.strictObject({
  title: heading,
  items: z
    .array(z.strictObject({ title: heading, description, mediaId: mediaId.nullable() }))
    .max(12),
});
export const ctaBlockDataSchema = z.strictObject({
  title: heading,
  description,
  button: button.nullable(),
});
export const faqBlockDataSchema = z.strictObject({
  title: heading,
  items: z.array(z.strictObject({ question: text(500), answer: text(3000) })).max(20),
});
export const statisticsBlockDataSchema = z.strictObject({
  title: heading,
  items: z.array(z.strictObject({ value: text(64), label: text(255) })).max(12),
});
export const spacerBlockDataSchema = z.strictObject({ size: z.enum(["SM", "MD", "LG", "XL"]) });

export const PAGE_BLOCK_REGISTRY = {
  HERO: {
    label: "Hero",
    schemaVersion: 1,
    schema: heroBlockDataSchema,
    defaults: (): z.input<typeof heroBlockDataSchema> => ({
      title: "",
      description: "",
      mediaId: null,
      button: null,
    }),
  },
  RICH_TEXT: {
    label: "Rich text",
    schemaVersion: 1,
    schema: richTextBlockDataSchema,
    defaults: (): z.input<typeof richTextBlockDataSchema> => ({
      sections: [{ kind: "PARAGRAPH", text: "" }],
    }),
  },
  IMAGE: {
    label: "Image",
    schemaVersion: 1,
    schema: imageBlockDataSchema,
    defaults: (): z.input<typeof imageBlockDataSchema> => ({
      mediaId: null,
      altText: "",
      caption: "",
    }),
  },
  GALLERY: {
    label: "Gallery",
    schemaVersion: 1,
    schema: galleryBlockDataSchema,
    defaults: (): z.input<typeof galleryBlockDataSchema> => ({ images: [], columns: 3 }),
  },
  FEATURES: {
    label: "Features",
    schemaVersion: 1,
    schema: featuresBlockDataSchema,
    defaults: (): z.input<typeof featuresBlockDataSchema> => ({ title: "", items: [] }),
  },
  CTA: {
    label: "Call to action",
    schemaVersion: 1,
    schema: ctaBlockDataSchema,
    defaults: (): z.input<typeof ctaBlockDataSchema> => ({
      title: "",
      description: "",
      button: null,
    }),
  },
  FAQ: {
    label: "FAQ",
    schemaVersion: 1,
    schema: faqBlockDataSchema,
    defaults: (): z.input<typeof faqBlockDataSchema> => ({ title: "", items: [] }),
  },
  STATISTICS: {
    label: "Statistics",
    schemaVersion: 1,
    schema: statisticsBlockDataSchema,
    defaults: (): z.input<typeof statisticsBlockDataSchema> => ({ title: "", items: [] }),
  },
  SPACER: {
    label: "Spacer",
    schemaVersion: 1,
    schema: spacerBlockDataSchema,
    defaults: (): z.input<typeof spacerBlockDataSchema> => ({ size: "MD" }),
  },
} as const satisfies Record<
  PageBlockKind,
  { label: string; schemaVersion: 1; schema: z.ZodType; defaults: () => unknown }
>;

const version = z.literal(PAGE_BLOCK_REGISTRY_VERSION);
// The discriminator preserves the relationship between type and data in TS.
export const pageBlockContentSchema = z
  .discriminatedUnion("type", [
    z.strictObject({ type: z.literal("HERO"), schemaVersion: version, data: heroBlockDataSchema }),
    z.strictObject({
      type: z.literal("RICH_TEXT"),
      schemaVersion: version,
      data: richTextBlockDataSchema,
    }),
    z.strictObject({
      type: z.literal("IMAGE"),
      schemaVersion: version,
      data: imageBlockDataSchema,
    }),
    z.strictObject({
      type: z.literal("GALLERY"),
      schemaVersion: version,
      data: galleryBlockDataSchema,
    }),
    z.strictObject({
      type: z.literal("FEATURES"),
      schemaVersion: version,
      data: featuresBlockDataSchema,
    }),
    z.strictObject({ type: z.literal("CTA"), schemaVersion: version, data: ctaBlockDataSchema }),
    z.strictObject({ type: z.literal("FAQ"), schemaVersion: version, data: faqBlockDataSchema }),
    z.strictObject({
      type: z.literal("STATISTICS"),
      schemaVersion: version,
      data: statisticsBlockDataSchema,
    }),
    z.strictObject({
      type: z.literal("SPACER"),
      schemaVersion: version,
      data: spacerBlockDataSchema,
    }),
  ])
  .refine((block) => fitsPageBlockData(block.data), {
    message: "Block data exceeds the JSONB byte budget",
    path: ["data"],
  });

export type PageBlockContent = z.infer<typeof pageBlockContentSchema>;
export type PageBlockData<K extends PageBlockKind> = Extract<PageBlockContent, { type: K }>["data"];

export function createDefaultPageBlock(type: PageBlockKind): PageBlockContent {
  const entry = PAGE_BLOCK_REGISTRY[type];
  return pageBlockContentSchema.parse({
    type,
    schemaVersion: entry.schemaVersion,
    data: entry.defaults(),
  });
}
