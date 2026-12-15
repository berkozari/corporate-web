import { z } from "zod";
import { corporateContentIdSchema } from "./corporate-content.js";

export const corporateEditorialKinds = [
  "services",
  "projects",
  "case-studies",
  "team-members",
  "faqs",
  "testimonials",
  "clients",
] as const;
export const corporateEditorialKindSchema = z.enum(corporateEditorialKinds);
export type CorporateEditorialKind = z.infer<typeof corporateEditorialKindSchema>;
export const corporateEditorialStateSchema = z.strictObject({
  position: z.number().int().min(0).max(2_147_483_647),
  isVisible: z.boolean(),
  isFeatured: z.boolean(),
});
export type CorporateEditorialState = z.infer<typeof corporateEditorialStateSchema>;
export function equalEditorialState(
  a: CorporateEditorialState,
  b: CorporateEditorialState,
): boolean {
  return a.position === b.position && a.isVisible === b.isVisible && a.isFeatured === b.isFeatured;
}
const item = z.strictObject({
  id: corporateContentIdSchema,
  expected: corporateEditorialStateSchema,
  next: corporateEditorialStateSchema,
});
export const corporateEditorialBatchSchema = z
  .strictObject({ items: z.array(item).min(1).max(100) })
  .superRefine(({ items }, ctx) => {
    const seen = new Set<string>();
    for (const [index, row] of items.entries()) {
      const id = row.id.toLowerCase();
      if (seen.has(id))
        ctx.addIssue({ code: "custom", path: ["items", index, "id"], message: "Duplicate record" });
      seen.add(id);
      if (equalEditorialState(row.expected, row.next))
        ctx.addIssue({
          code: "custom",
          path: ["items", index, "next"],
          message: "No editorial change",
        });
    }
  });
export type CorporateEditorialBatch = z.infer<typeof corporateEditorialBatchSchema>;
export const corporateEditorialBatchResponseSchema = z.strictObject({
  success: z.literal(true),
  data: z.strictObject({ updated: z.number().int().min(1).max(100) }),
});
