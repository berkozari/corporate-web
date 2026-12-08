export const permissions = {
  settings: {
    read: "settings:read",
    create: "settings:create",
    update: "settings:update",
    delete: "settings:delete",
  },
} as const;

export type Permission = (typeof permissions.settings)[keyof typeof permissions.settings];

const adminPermissions: ReadonlySet<string> = new Set(Object.values(permissions.settings));

export function hasPermissions(role: unknown, required: readonly string[]): boolean {
  if (required.length === 0) return false;

  if (role !== "ADMIN") return false;

  return required.every((permission) => adminPermissions.has(permission));
}
