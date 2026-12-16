import { z } from "zod";
import { navigationLocationSchema, navigationRouteKeySchema } from "./navigation-management.js";
export const navigationMenuIdSchema = z.object({ id: z.uuid() });
export const navigationMenuItemResponseSchema = z.object({
  id: z.uuid(),
  parentId: z.uuid().nullable(),
  pageId: z.uuid().nullable(),
  targetType: z.enum(["PAGE", "ROUTE", "EXTERNAL", "GROUP"]),
  label: z.string(),
  labelTr: z.string().nullable(),
  routeKey: navigationRouteKeySchema.nullable(),
  externalUrl: z.string().nullable(),
  position: z.number().int().nonnegative(),
  isEnabled: z.boolean(),
  openInNewTab: z.boolean(),
});
export const navigationMenuSchema = z.object({
  id: z.uuid(),
  location: navigationLocationSchema,
  name: z.string(),
  isEnabled: z.boolean(),
  version: z.number().int().nonnegative(),
  items: z.array(navigationMenuItemResponseSchema).max(100),
});
export const navigationMenuResponseSchema = z.object({
  success: z.literal(true),
  data: navigationMenuSchema,
});
export const navigationMenuListResponseSchema = z.object({
  success: z.literal(true),
  data: z.array(navigationMenuSchema).max(3),
});
export type NavigationMenu = z.infer<typeof navigationMenuSchema>;
