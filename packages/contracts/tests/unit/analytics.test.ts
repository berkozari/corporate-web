import { describe, expect, it } from "vitest";
import { analyticsEventInputSchema } from "../../src/analytics.js";
const base = {
  id: "12345678-1234-4123-8123-123456789abc",
  kind: "PAGE_VIEW",
  locale: "en",
  pageCategory: "HOME",
  referrer: "DIRECT",
};
describe("analytics event boundaries", () => {
  it("accepts bounded page view", () =>
    expect(analyticsEventInputSchema.safeParse(base).success).toBe(true));
  it.each([
    { email: "private@example.invalid" },
    { referrer: "https://example.invalid/private" },
    { locale: "de" },
    { pageCategory: "PREVIEW" },
    { slug: "private" },
    { pageCategory: "CMS_PAGE" },
    { kind: "CONTACT_SUBMITTED" },
  ])("rejects unsafe or inconsistent input %o", (override) =>
    expect(analyticsEventInputSchema.safeParse({ ...base, ...override }).success).toBe(false),
  );
  it("accepts contact conversion without referrer", () =>
    expect(
      analyticsEventInputSchema.safeParse({
        id: base.id,
        kind: "CONTACT_SUBMITTED",
        locale: "tr",
        pageCategory: "CONTACT",
      }).success,
    ).toBe(true));
  it("accepts career conversion with slug", () =>
    expect(
      analyticsEventInputSchema.safeParse({
        id: base.id,
        kind: "JOB_APPLICATION_SUBMITTED",
        locale: "tr",
        pageCategory: "CAREER_DETAIL",
        slug: "developer",
      }).success,
    ).toBe(true));
});
