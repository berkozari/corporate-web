import { z } from "zod";

export const navigationLocationSchema = z.enum(["HEADER", "FOOTER", "UTILITY"]);
export const navigationRouteKeySchema = z.enum(["home", "blog", "careers", "contact", "search"]);
export const NAVIGATION_MAX_ITEMS = 100;
export const NAVIGATION_MAX_DEPTH = 3;
const id = z
  .string()
  .uuid()
  .transform((value) => value.toLowerCase());
const label = z.string().trim().min(1).max(160);
const name = z.string().trim().min(1).max(120);
// Validate the raw value before URL parsing; parsers may normalize away tabs and newlines.
const externalUrl = z
  .string()
  .max(2048)
  .refine((value) => {
    const prefix = value.startsWith("https://") ? 8 : value.startsWith("http://") ? 7 : 0;
    if (
      !prefix ||
      Array.from(value).some((character) => {
        const code = character.charCodeAt(0);
        return code <= 32 || code === 127 || code === 92;
      })
    )
      return false;
    const authority = value.slice(prefix).split(/[/?#]/, 1)[0];
    return Boolean(authority) && !authority?.includes("@");
  }, "Invalid raw external link")
  .pipe(z.string().url());
export const navigationExternalUrlSchema = externalUrl;
const base = z.object({
  id,
  parentId: id.nullable(),
  label,
  labelTr: label.nullable(),
  isEnabled: z.boolean(),
});
export const navigationItemInputSchema = z.discriminatedUnion("targetType", [
  base
    .extend({
      targetType: z.literal("PAGE"),
      pageId: id,
      routeKey: z.null(),
      externalUrl: z.null(),
      openInNewTab: z.literal(false),
    })
    .strict(),
  base
    .extend({
      targetType: z.literal("ROUTE"),
      pageId: z.null(),
      routeKey: navigationRouteKeySchema,
      externalUrl: z.null(),
      openInNewTab: z.literal(false),
    })
    .strict(),
  base
    .extend({
      targetType: z.literal("EXTERNAL"),
      pageId: z.null(),
      routeKey: z.null(),
      externalUrl,
      openInNewTab: z.boolean(),
    })
    .strict(),
  base
    .extend({
      targetType: z.literal("GROUP"),
      pageId: z.null(),
      routeKey: z.null(),
      externalUrl: z.null(),
      openInNewTab: z.literal(false),
    })
    .strict(),
]);
export const createNavigationMenuSchema = z
  .object({ location: navigationLocationSchema, name })
  .strict();
export const replaceNavigationMenuSchema = z
  .object({
    version: z.number().int().min(0).max(2147483646),
    name,
    isEnabled: z.boolean(),
    items: z.array(navigationItemInputSchema).max(NAVIGATION_MAX_ITEMS),
  })
  .strict()
  .superRefine(({ items }, ctx) => {
    const byId = new Map(items.map((item) => [item.id, item]));
    for (const [index, item] of items.entries()) {
      const issue = (message: string) =>
        ctx.addIssue({ code: "custom", path: ["items", index, "parentId"], message });
      if (byId.size !== items.length) {
        ctx.addIssue({ code: "custom", path: ["items"], message: "Duplicate item IDs" });
        return;
      }
      const seen = new Set([item.id]);
      let parent = item.parentId;
      let depth = 1;
      while (parent !== null) {
        if (seen.has(parent)) {
          issue("Cyclic menu hierarchy");
          break;
        }
        const ancestor = byId.get(parent);
        if (!ancestor) {
          issue("Parent must belong to the submitted menu");
          break;
        }
        seen.add(parent);
        depth += 1;
        if (depth > NAVIGATION_MAX_DEPTH) {
          issue("Menu depth limit exceeded");
          break;
        }
        parent = ancestor.parentId;
      }
    }
  });
export type NavigationItemInput = z.infer<typeof navigationItemInputSchema>;
export type CreateNavigationMenu = z.infer<typeof createNavigationMenuSchema>;
export type ReplaceNavigationMenu = z.infer<typeof replaceNavigationMenuSchema>;

// The request array defines relative sibling order; never trust a client position.
export function navigationSiblingPositions(items: readonly NavigationItemInput[]) {
  const counters = new Map<string | null, number>();
  return items.map((item) => {
    const position = counters.get(item.parentId) ?? 0;
    counters.set(item.parentId, position + 1);
    return { ...item, position };
  });
}
