export const PERMISSIONS = [
  "media:upload",
  "media:read",
  "media:update",
  "media:delete",
  "pages:read",
  "pages:create",
  "pages:update",
  "pages:delete",
  "pages:publish",
  "settings:read",
  "settings:create",
  "settings:update",
  "settings:delete",
] as const;

export type Permission = (typeof PERMISSIONS)[number];
export type AuthorizationRole = "ADMIN" | "EDITOR" | "AUTHOR";

const grants: Readonly<Record<AuthorizationRole, readonly Permission[]>> = {
  ADMIN: [
    "media:upload",
    "media:read",
    "media:update",
    "media:delete",
    "pages:read",
    "pages:create",
    "pages:update",
    "pages:delete",
    "pages:publish",
    "settings:read",
    "settings:create",
    "settings:update",
    "settings:delete",
  ],
  EDITOR: [],
  AUTHOR: [],
};

export function hasPermission(role: unknown, permission: unknown): boolean {
  if (typeof role !== "string" || !Object.hasOwn(grants, role)) return false;
  return grants[role as AuthorizationRole].some((allowed) => allowed === permission);
}
