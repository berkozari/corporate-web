import assert from "node:assert/strict";
import { test } from "node:test";

const base = new URL(process.env.I18N_TEST_BASE_URL ?? "http://localhost:3000");

assert.ok(
  ["http:", "https:"].includes(base.protocol) &&
    ["localhost", "127.0.0.1", "[::1]"].includes(base.hostname),
  "A local web instance is required",
);

function request(path, options = {}) {
  return fetch(new URL(path, base), {
    ...options,
    signal: AbortSignal.timeout(30000),
  });
}

test("root redirects to the default locale", async () => {
  const response = await request("/", {
    redirect: "manual",
  });

  assert.ok([307, 308].includes(response.status));

  const location = response.headers.get("location");

  assert.ok(location);
  assert.equal(new URL(location, base).pathname, "/en");
});

test("root redirect preserves query parameters", async () => {
  const response = await request("/?ref=smoke", {
    redirect: "manual",
  });

  assert.ok([307, 308].includes(response.status));

  const location = response.headers.get("location");
  assert.ok(location);

  const target = new URL(location, base);

  assert.equal(target.pathname, "/en");
  assert.equal(target.searchParams.get("ref"), "smoke");
});

test("default locale ignores browser language and locale cookie", async () => {
  const response = await request("/", {
    redirect: "manual",
    headers: {
      "accept-language": "tr-TR,tr;q=0.9",
      cookie: "NEXT_LOCALE=tr",
    },
  });

  assert.ok([307, 308].includes(response.status));

  const location = response.headers.get("location");

  assert.ok(location);
  assert.equal(new URL(location, base).pathname, "/en");
});

test("English home page renders correctly", async () => {
  const response = await request("/en");
  const html = await response.text();

  assert.equal(response.status, 200);
  assert.match(html, /<html\b[^>]*\blang="en"/);
  assert.match(html, /Welcome to our website/);
});

test("Turkish home page renders correctly", async () => {
  const response = await request("/tr");
  const html = await response.text();

  assert.equal(response.status, 200);
  assert.match(html, /<html\b[^>]*\blang="tr"/);
  assert.match(html, /Web sitemize hoş geldiniz/);
});

test("English unknown routes return localized 404", async () => {
  const response = await request("/en/unknown-smoke");
  const html = await response.text();

  assert.equal(response.status, 404);
  assert.match(html, /Page not found/);
});

test("Turkish unknown routes return localized 404", async () => {
  const response = await request("/tr/unknown-smoke");
  const html = await response.text();

  assert.equal(response.status, 404);
  assert.match(html, /Sayfa bulunamadı/);
});

test("unsupported locale does not resolve to a valid page", async () => {
  const response = await request("/de");

  assert.equal(response.status, 404);
});

test("static assets are not locale redirected", async () => {
  const response = await request("/favicon.ico", {
    redirect: "manual",
  });

  assert.ok([200, 404].includes(response.status));
});

test("API paths are not locale redirected", async () => {
  const response = await request("/api/unknown-smoke", {
    redirect: "manual",
  });

  assert.ok(![301, 302, 307, 308].includes(response.status));
});
