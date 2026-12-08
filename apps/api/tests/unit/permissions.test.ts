import { describe, expect, it } from "vitest";
import { hasPermission, PERMISSIONS } from "../../src/constants/permissions.js";
describe("Default-deny permissions", () => {
  it.each(PERMISSIONS)("allows ADMIN %s", (permission) => {
    expect(hasPermission("ADMIN", permission)).toBe(true);
  });
  it.each(["EDITOR", "AUTHOR"])("denies all settings permissions to %s", (role) => {
    for (const permission of PERMISSIONS) expect(hasPermission(role, permission)).toBe(false);
  });
  it.each([undefined, null, "admin", "UNKNOWN", "__proto__", "constructor"])(
    "denies unknown role %#",
    (role) => {
      expect(hasPermission(role, "settings:read")).toBe(false);
    },
  );
  it("does not grant unknown permissions even to ADMIN", () => {
    expect(hasPermission("ADMIN", "settings:*")).toBe(false);
    expect(hasPermission("ADMIN", "unknown:read")).toBe(false);
  });
});
