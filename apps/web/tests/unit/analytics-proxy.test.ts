// @vitest-environment node
import { NextRequest } from "next/server";
import { createSiteConsentRecord } from "@corporate-web/contracts";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { POST } from "@/app/api/analytics/events/route";
const categories = { analytics: true, preferences: false, marketing: false };
const event = {
  id: "12345678-1234-4123-8123-123456789abc",
  kind: "PAGE_VIEW",
  locale: "en",
  pageCategory: "HOME",
  referrer: "DIRECT",
};
function consent(allowed = true) {
  return createSiteConsentRecord(
    `v1-${"a".repeat(64)}`,
    { ...categories, analytics: allowed },
    categories,
    Date.now(),
  );
}
function request(
  options: {
    headers?: Record<string, string>;
    body?: string;
    search?: string;
    allowed?: boolean;
  } = {},
) {
  return new NextRequest(`https://site.example.test/api/analytics/events${options.search ?? ""}`, {
    method: "POST",
    headers: {
      origin: "https://site.example.test",
      host: "site.example.test",
      "sec-fetch-site": "same-origin",
      "content-type": "application/json",
      cookie: `corporate_web_consent=${encodeURIComponent(JSON.stringify(consent(options.allowed)))}`,
      authorization: "Bearer test-only",
      ...options.headers,
    },
    body: options.body ?? JSON.stringify(event),
  });
}
const fetchMock = vi.fn<typeof fetch>();
beforeEach(() => {
  vi.stubEnv("CMS_API_ORIGIN", "http://api.example.test:4000");
  fetchMock.mockReset();
  fetchMock.mockResolvedValue(new Response(null, { status: 204 }));
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});
describe("Analytics proxy boundary", () => {
  it.each<Record<string, string>>([
    { origin: "https://other.example.test" },
    { "sec-fetch-site": "cross-site" },
    { cookie: "" },
  ])("rejects unauthorized request headers %j", async (headers) => {
    const response = await POST(request({ headers }));
    expect(response.status).toBe(403);
    expect(fetchMock).not.toHaveBeenCalled();
  });
  it("rejects denied analytics consent", async () => {
    expect((await POST(request({ allowed: false }))).status).toBe(403);
    expect(fetchMock).not.toHaveBeenCalled();
  });
  it.each<{ search?: string; headers?: Record<string, string> }>([
    { search: "?extra=1" },
    { headers: { "content-type": "text/plain" } },
    { headers: { "content-encoding": "gzip" } },
  ])("rejects unexpected transport %j", async (options) => {
    expect((await POST(request(options))).status).toBe(400);
    expect(fetchMock).not.toHaveBeenCalled();
  });
  it("rejects oversized bodies before forwarding", async () => {
    expect((await POST(request({ body: "x".repeat(1025) }))).status).toBe(413);
    expect(fetchMock).not.toHaveBeenCalled();
  });
  it("rejects schema-invalid events before forwarding", async () => {
    expect(
      (await POST(request({ body: JSON.stringify({ ...event, privateField: "not allowed" }) })))
        .status,
    ).toBe(400);
    expect(fetchMock).not.toHaveBeenCalled();
  });
  it("forwards only validated event and consent with no cookie or authorization header", async () => {
    const response = await POST(request());
    expect(response.status).toBe(204);
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(String(url)).toBe("http://api.example.test:4000/api/v1/public/analytics/events");
    expect(init).toMatchObject({
      method: "POST",
      cache: "no-store",
      redirect: "error",
      headers: { "Content-Type": "application/json" },
    });
    const headers = new Headers(init?.headers);
    expect(headers.has("cookie")).toBe(false);
    expect(headers.has("authorization")).toBe(false);
    expect(JSON.parse(String(init?.body))).toMatchObject({ event, consent: { analytics: true } });
  });
  it.each([429, 403, 500])("maps upstream status %i safely", async (status) => {
    fetchMock.mockResolvedValue(new Response("private detail", { status }));
    const response = await POST(request());
    expect(response.status).toBe(status === 500 ? 503 : status);
    expect(await response.text()).toBe("");
  });
  it("fails closed on transport errors", async () => {
    fetchMock.mockRejectedValue(new Error("private upstream detail"));
    const response = await POST(request());
    expect(response.status).toBe(503);
    expect(await response.text()).toBe("");
  });
});
