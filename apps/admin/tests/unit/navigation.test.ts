import { describe, expect, it } from "vitest";

import { getVisibleNavigation, getNavigationLabel } from "@/config/navigation";

describe("Admin navigation", () => {
  it("shows all available routes for ADMIN", () => {
    expect(getVisibleNavigation("ADMIN").map((item) => item.href)).toEqual([
      "/",
      "/settings",
      "/media",
      "/pages",
      "/services",
      "/projects",
      "/case-studies",
      "/team-members",
      "/faqs",
      "/testimonials",
      "/clients",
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
    ["/services", "Services"],
    ["/projects/", "Projects & Portfolio"],
    ["/case-studies", "Case Studies"],
    ["/team-members", "Team Members"],
    ["/faqs", "FAQs"],
    ["/testimonials", "Testimonials"],
    ["/clients", "Clients"],
    ["/unknown", "Page not found"],
  ])("resolves breadcrumb for %s", (pathname, label) => {
    expect(getNavigationLabel(pathname)).toBe(label);
  });
});
