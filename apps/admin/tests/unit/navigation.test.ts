import { describe, expect, it } from "vitest";

import { getVisibleNavigation, getNavigationLabel } from "@/config/navigation";

describe("Admin navigation", () => {
  it("shows all available routes for ADMIN", () => {
    expect(getVisibleNavigation("ADMIN").map((item) => item.href)).toEqual([
      "/",
      "/monitoring",
      "/analytics",
      "/audit-logs",
      "/navigation",
      "/site-configuration",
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
      "/blog-posts",
      "/blog-authors",
      "/blog-categories",
      "/blog-tags",
      "/contact-submissions",
      "/job-openings",
      "/job-applications",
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
    ["/monitoring/", "Monitoring"],
    ["/analytics/", "Analytics"],
    ["/audit-logs/", "Audit Logs"],
    ["/navigation/", "Navigation"],
    ["/site-configuration/", "Site Configuration"],
    ["/settings/", "Settings"],
    ["/services", "Services"],
    ["/projects/", "Projects & Portfolio"],
    ["/case-studies", "Case Studies"],
    ["/team-members", "Team Members"],
    ["/faqs", "FAQs"],
    ["/testimonials", "Testimonials"],
    ["/clients", "Clients"],
    ["/blog-posts", "Blog Posts"],
    ["/blog-authors", "Blog Authors"],
    ["/blog-categories", "Blog Categories"],
    ["/blog-tags", "Blog Tags"],
    ["/contact-submissions", "Contact Submissions"],
    ["/job-openings", "Job Openings"],
    ["/job-applications", "Job Applications"],
    ["/unknown", "Page not found"],
  ])("resolves breadcrumb for %s", (pathname, label) => {
    expect(getNavigationLabel(pathname)).toBe(label);
  });
});
