// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { POST } from "@/app/api/draft-preview/route";
const input = { token: "a".repeat(43), locale: "tr" };
const preview = {
  success: true,
  data: {
    revisionId: "550e8400-e29b-41d4-a716-446655440000",
    number: 1,
    lockVersion: 0,
    locale: "tr",
    expiresAt: "2030-01-01T00:00:00.000Z",
    page: {
      title: "Taslak",
      slug: "taslak",
      body: "Private draft",
      seoTitle: null,
      seoDescription: null,
    },
    blocks: [],
  },
};
function request(body = JSON.stringify(input), contentType = "application/json") {
  return new Request("https://site.example.test/api/draft-preview", {
    method: "POST",
    headers: {
      "content-type": contentType,
      authorization: "Bearer test-only",
      cookie: "private=fixture",
    },
    body,
  });
}
const fetchMock = vi.fn<typeof fetch>();
beforeEach(() => {
  vi.stubEnv("CMS_API_ORIGIN", "http://api.example.test:4000");
  fetchMock.mockReset();
  fetchMock.mockImplementation(async () => Response.json(preview));
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});
function privateHeaders(response: Response) {
  expect(response.headers.get("cache-control")).toBe("private, no-store, max-age=0");
  expect(response.headers.get("x-robots-tag")).toBe("noindex, nofollow, noarchive");
  expect(response.headers.get("referrer-policy")).toBe("no-referrer");
}
describe("Draft preview proxy boundary", () => {
  it.each([
    ["text/plain", JSON.stringify(input), 415],
    ["application/json", "x".repeat(1025), 413],
    ["application/json", JSON.stringify({ ...input, token: "bad" }), 400],
    ["application/json", "{", 400],
  ] as const)("rejects invalid input (%s, %i)", async (type, body, status) => {
    const response = await POST(request(body, type));
    expect(response.status).toBe(status);
    privateHeaders(response);
    expect(fetchMock).not.toHaveBeenCalled();
  });
  it("forwards valid input by POST without credentials and preserves private headers", async () => {
    const response = await POST(request());
    expect(response.status).toBe(200);
    privateHeaders(response);
    expect(await response.json()).toEqual(preview);
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(String(url)).toBe("http://api.example.test:4000/api/v1/preview/resolve");
    expect(init).toMatchObject({
      method: "POST",
      body: JSON.stringify(input),
      cache: "no-store",
      redirect: "error",
    });
    const headers = new Headers(init?.headers);
    expect(headers.has("authorization")).toBe(false);
    expect(headers.has("cookie")).toBe(false);
  });
  it("rejects an unexpected locale even if the response is otherwise valid", async () => {
    fetchMock.mockResolvedValue(
      Response.json({ ...preview, data: { ...preview.data, locale: "en" } }),
    );
    const response = await POST(request());
    expect(response.status).toBe(503);
    privateHeaders(response);
    expect(await response.json()).toEqual({ success: false, message: "Preview unavailable" });
  });
  it.each([404, 429, 500])("sanitizes upstream error %i", async (status) => {
    fetchMock.mockResolvedValue(new Response("private error", { status }));
    const response = await POST(request());
    expect(response.status).toBe(status === 500 ? 503 : status);
    privateHeaders(response);
    expect(await response.json()).toEqual({ success: false, message: "Preview unavailable" });
  });
  it("rejects an origin with a path", async () => {
    vi.stubEnv("CMS_API_ORIGIN", "http://api.example.test/private");
    const response = await POST(request());
    expect(response.status).toBe(503);
    privateHeaders(response);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
