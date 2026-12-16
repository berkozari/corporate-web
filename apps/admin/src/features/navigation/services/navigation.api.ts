import {
  createNavigationMenuSchema,
  replaceNavigationMenuSchema,
  navigationMenuIdSchema,
  navigationMenuListResponseSchema,
  navigationMenuResponseSchema,
} from "@corporate-web/contracts";
import { authenticatedRequest } from "@/services/api/authenticated-api";
const base = "/admin/navigation/menus";
export async function listMenus(signal: AbortSignal) {
  return (await authenticatedRequest(base, navigationMenuListResponseSchema, { signal })).data;
}
export async function createMenu(input: unknown) {
  const data = createNavigationMenuSchema.parse(input);
  const result = (
    await authenticatedRequest(base, navigationMenuResponseSchema, { method: "POST", data })
  ).data;
  if (result.location !== data.location) throw new Error("Invalid menu identity");
  return result;
}
export async function saveMenu(id: string, input: unknown) {
  const data = replaceNavigationMenuSchema.parse(input);
  const result = (
    await authenticatedRequest(
      `${base}/${navigationMenuIdSchema.parse({ id }).id}`,
      navigationMenuResponseSchema,
      { method: "PUT", data },
    )
  ).data;
  if (result.id !== id || result.version !== data.version + 1)
    throw new Error("Invalid menu revision");
  return result;
}
