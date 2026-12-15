import { z } from "zod";
import { corporateEditorialKindSchema } from "./corporate-editorial.js";
import { corporateContentIdSchema } from "./corporate-content.js";
import { revisionPublishSchema } from "./revision-content.js";

export const corporateImportSchema = revisionPublishSchema.extend({
  kind: corporateEditorialKindSchema,
  ids: z
    .array(corporateContentIdSchema)
    .min(1)
    .max(10)
    .refine(
      (ids) => new Set(ids.map((id) => id.toLowerCase())).size === ids.length,
      "Duplicate corporate records",
    ),
  featuredOnly: z.boolean(),
});
export type CorporateImport = z.infer<typeof corporateImportSchema>;
