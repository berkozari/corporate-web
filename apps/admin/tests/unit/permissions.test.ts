import { describe, expect, it } from "vitest";

import { hasPermissions, permissions } from "@/features/auth/utils/permissions";

describe("Frontend permissions", () => {
  it("allows all defined settings permissions for ADMIN", () => {
    expect(hasPermissions("ADMIN", Object.values(permissions.settings))).toBe(true);
  });

  it.each(["EDITOR", "AUTHOR"])("denies settings permissions for %s", (role) => {
    expect(hasPermissions(role, [permissions.settings.read])).toBe(false);
  });

  it("rejects unknown roles", () => {
    expect(hasPermissions("SUPER_ADMIN", [permissions.settings.read])).toBe(false);

    expect(hasPermissions(undefined, [permissions.settings.read])).toBe(false);
  });

  it("rejects empty permission requirements", () => {
    expect(hasPermissions("ADMIN", [])).toBe(false);
  });

  it("rejects unknown permissions", () => {
    expect(hasPermissions("ADMIN", ["unknown:read"])).toBe(false);
  });

  it("requires every requested permission", () => {
    expect(hasPermissions("ADMIN", [permissions.settings.read, "unknown:write"])).toBe(false);
  });
});
