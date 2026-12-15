import { z } from "zod";
import { siteLocaleSchema } from "./locales.js";

// Foundation only: no public HTTP endpoint until ranking and pagination are implemented.
export const contentSearchInputSchema = z.strictObject({
  locale: siteLocaleSchema,
  query: z
    .string()
    .max(200)
    .refine(
      (value) =>
        [...value].every((character) => {
          const point = character.codePointAt(0) ?? 0;
          return (
            point >= 32 && !(point >= 127 && point <= 159) && !(point >= 0xd800 && point <= 0xdfff)
          );
        }),
      "Search query must not contain control characters or invalid Unicode",
    )
    .trim()
    .min(2)
    .max(160),
});
export type ContentSearchInput = z.infer<typeof contentSearchInputSchema>;
export type ContentSearchMatch = {
  kind: "PAGE" | "BLOG";
  id: string;
  locale: ContentSearchInput["locale"];
  slug: string;
  title: string;
  publishedAt: string;
};
