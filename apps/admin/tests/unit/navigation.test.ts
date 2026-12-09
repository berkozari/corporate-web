import { describe, expect, it } from "vitest";

import { getVisibleNavigation, getNavigationLabel } from "@/config/navigation";

describe("Admin navigation", () => {
  it("shows all available routes for ADMIN", () => {
    expect(getVisibleNavigation("ADMIN").map((item) => item.href)).toEqual([
      "/",
      "/settings",
      "/media",
      "/pages",
    ]);
  });

  it.each(["EDITOR", "AUTHOR"])("restricts navigation for %s", (role) => {
    expect(getVisibleNavigation(role).map((item) => item.href)).toEqual(["/"]);
  });

  it("denies navigation for unknown roles", () => {
    expect(getVisibleNavigation(undefined)).toEqual([]);
    expect(getVisibleNavigation("UNKNOWN")).toEqual([]);
  });

  it.each([
    ["/", "Dashboard"],
    ["/settings/", "Settings"],
    ["/unknown", "Page not found"],
  ])("resolves breadcrumb for %s", (pathname, label) => {
    expect(getNavigationLabel(pathname)).toBe(label);
  });
});
