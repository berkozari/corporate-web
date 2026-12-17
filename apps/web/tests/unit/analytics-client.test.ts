import { afterEach, describe, expect, it, vi } from "vitest";
import { createSiteConsentRecord, type PublicSiteLegal } from "@corporate-web/contracts";
import { recordAnalytics } from "../../src/features/analytics/Analytics";
const categories = { analytics: true, preferences: false, marketing: false };
const legal: PublicSiteLegal = {
  policyVersion: `v1-${"a".repeat(64)}`,
  availableCategories: categories,
  links: [],
};
const input = {
  kind: "PAGE_VIEW",
  locale: "en",
  pageCategory: "HOME",
  referrer: "DIRECT",
} as const;
function setup(analytics: boolean, age = 0) {
  const consent = createSiteConsentRecord(
    legal.policyVersion,
    { ...categories, analytics },
    categories,
    Date.now() - age,
  );
  vi.stubGlobal("document", {
    cookie: `corporate_web_consent=${encodeURIComponent(JSON.stringify(consent))}`,
  });
  vi.stubGlobal("crypto", { randomUUID: () => "12345678-1234-4123-8123-123456789abc" });
  const fetch = vi.fn().mockResolvedValue(new Response(null, { status: 204 }));
  vi.stubGlobal("fetch", fetch);
  return fetch;
}
afterEach(() => vi.unstubAllGlobals());
describe("analytics client consent gate", () => {
  it("does not send when consent is denied or policy missing", () => {
    const fetch = setup(false);
    expect(recordAnalytics(legal, input)).toBe(false);
    expect(recordAnalytics(null, input)).toBe(false);
    expect(fetch).not.toHaveBeenCalled();
  });
  it("does not send expired consent", () => {
    const fetch = setup(true, 181 * 86400000);
    expect(recordAnalytics(legal, input)).toBe(false);
    expect(fetch).not.toHaveBeenCalled();
  });
  it("sends typed data only with current consent", () => {
    const fetch = setup(true);
    expect(recordAnalytics(legal, input)).toBe(true);
    expect(fetch).toHaveBeenCalledWith(
      "/api/analytics/events",
      expect.objectContaining({ credentials: "same-origin" }),
    );
    expect(JSON.parse(fetch.mock.calls[0]?.[1].body as string)).toEqual({
      ...input,
      id: "12345678-1234-4123-8123-123456789abc",
    });
  });
  it("does not propagate telemetry failures", () => {
    const fetch = setup(true);
    fetch.mockRejectedValueOnce(new Error("offline"));
    expect(recordAnalytics(legal, input)).toBe(true);
  });
});
