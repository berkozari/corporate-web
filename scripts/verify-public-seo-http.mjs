import assert from "node:assert/strict";
import { performance } from "node:perf_hooks";

// Read-only HTTP smoke. Not a full HTML/XML parser or a browser audit.
function origin(value, loopback = true) {
  const url = new URL(value);
  assert.ok(["http:", "https:"].includes(url.protocol));
  if (loopback) {
    assert.equal(url.protocol, "http:");
    assert.ok(["localhost", "127.0.0.1", "[::1]"].includes(url.hostname));
  }
  assert.equal(url.pathname, "/");
  assert.ok(!url.username && !url.password && !url.search && !url.hash);
  return url.origin;
}
const web = origin(process.env.SITE_SMOKE_WEB_ORIGIN ?? "http://localhost:3000");
const api = origin(process.env.SITE_SMOKE_API_ORIGIN ?? "http://localhost:4000");
const canonical = origin(process.env.SEO_EXPECT_ORIGIN ?? process.env.SITE_ORIGIN ?? web, false);
const indexing = process.env.SEO_EXPECT_INDEXING === "true";
const fixture = process.env.SITE_EXPECT_CI_FIXTURE === "true";
let checks = 0;
function pass(label) {
  checks++;
  console.log(`[PUBLIC_SEO_HTTP] PASS: ${label}`);
}
async function request(base, path, status = 200) {
  const started = performance.now();
  const res = await fetch(new URL(path, base), {
    cache: "no-store",
    redirect: "error",
    signal: AbortSignal.timeout(25000),
  });
  assert.equal(res.status, status, `${path}: unexpected HTTP status`);
  const body = await res.text();
  console.log(
    `[PUBLIC_SEO_HTTP] INFO: ${path} ${Math.round(performance.now() - started)} ms, ${Buffer.byteLength(body)} decoded bytes`,
  );
  return { res, body };
}
function attr(tag, key) {
  return tag.match(new RegExp(`\\s${key}="([^"]*)"`, "i"))?.[1];
}
function tags(html, name) {
  return html.match(new RegExp(`<${name}\\b[^>]*>`, "gi")) ?? [];
}
function canonicalTag(html, path) {
  const links = tags(html, "link").filter((t) => attr(t, "rel") === "canonical");
  assert.equal(links.length, 1, `${path}: expected exactly one canonical`);
  assert.equal(attr(links[0], "href"), canonical + path);
}
function languages(html) {
  const result = new Map();
  for (const tag of tags(html, "link").filter(
    (t) => attr(t, "rel") === "alternate" && attr(t, "hreflang"),
  )) {
    const lang = attr(tag, "hreflang");
    assert.ok(!result.has(lang), `duplicate hreflang ${lang}`);
    result.set(lang, attr(tag, "href"));
  }
  return result;
}
function checkJsonLd(html, kind, url) {
  const data = [...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)]
    .filter((m) => attr(m[1], "type") === "application/ld+json")
    .map((m) => JSON.parse(m[2]));
  assert.ok(
    data.some((item) => item["@type"] === kind && item.url === url),
    `Missing ${kind} JSON-LD`,
  );
}
function noStore(res) {
  assert.match(res.headers.get("cache-control") ?? "", /\bno-store\b/i);
}
for (const locale of ["en", "tr"]) {
  const path = `/${locale}`;
  const { body, res } = await request(web, path);
  assert.match(res.headers.get("content-type") ?? "", /text\/html/i);
  assert.ok(tags(body, "html").some((tag) => attr(tag, "lang") === locale));
  assert.match(body, /<title>[^<]+<\/title>/i);
  canonicalTag(body, path);
  assert.deepEqual(
    languages(body),
    new Map([
      ["en", canonical + "/en"],
      ["tr", canonical + "/tr"],
      ["x-default", canonical + "/en"],
    ]),
  );
  checkJsonLd(body, "WebSite", canonical + path);
  assert.match(body, /<h1\b/i);
  pass(`${locale} home metadata, language, structured data and heading`);
}
const robots = await request(web, "/robots.txt");
noStore(robots.res);
assert.match(robots.res.headers.get("content-type") ?? "", /^text\/plain/i);
assert.equal(
  robots.body.trim(),
  indexing
    ? `User-agent: *\nAllow: /\nSitemap: ${canonical}/sitemap.xml`
    : "User-agent: *\nDisallow: /",
);
pass("robots indexing policy and cache control");
const sitemap = await request(web, "/sitemap.xml");
noStore(sitemap.res);
assert.match(sitemap.res.headers.get("content-type") ?? "", /^application\/xml/i);
assert.match(sitemap.body, /<urlset\b[^>]*xmlns:xhtml="http:\/\/www\.w3\.org\/1999\/xhtml"/);
assert.ok(sitemap.body.trim().endsWith("</urlset>"));
const entries = new Map();
function localizedUrl(value) {
  assert.equal(typeof value, "string");
  const url = new URL(value);
  assert.equal(url.origin, canonical);
  assert.match(url.pathname, /^\/(en|tr)(\/[a-z0-9-]+)*$/);
  assert.ok(!url.search && !url.hash && !url.username && !url.password);
  return url;
}
for (const [, entry] of sitemap.body.matchAll(/<url>([\s\S]*?)<\/url>/g)) {
  const locations = [...entry.matchAll(/<loc>([^<]+)<\/loc>/g)];
  assert.equal(locations.length, 1);
  const loc = locations[0][1];
  const url = localizedUrl(loc);
  assert.ok(!entries.has(loc), `Duplicate sitemap URL: ${loc}`);
  const alternates = new Map();
  for (const link of tags(entry, "xhtml:link")) {
    assert.equal(attr(link, "rel"), "alternate");
    const lang = attr(link, "hreflang");
    const href = attr(link, "href");
    assert.ok(["en", "tr", "x-default"].includes(lang));
    assert.ok(!alternates.has(lang));
    assert.ok(localizedUrl(href).pathname.startsWith(`/${lang === "x-default" ? "en" : lang}`));
    alternates.set(lang, href);
  }
  assert.equal(alternates.get(url.pathname.split("/")[1]), loc);
  assert.equal(alternates.get("x-default"), alternates.get("en"));
  entries.set(loc, alternates);
}
assert.equal(entries.size, (sitemap.body.match(/<url>/g) ?? []).length);
for (const [loc, alternates] of entries) {
  for (const href of alternates.values()) {
    assert.ok(entries.has(href), `${loc}: missing alternate ${href}`);
    assert.deepEqual(entries.get(href), alternates, `${loc}: nonreciprocal alternates`);
  }
}
for (const locale of ["en", "tr"]) {
  for (const suffix of ["", "/blog", "/careers/openings"]) {
    assert.ok(
      entries.has(`${canonical}/${locale}${suffix}`),
      `Missing sitemap route ${locale}${suffix}`,
    );
  }
  for (const suffix of ["/search", "/contact"]) {
    assert.ok(!entries.has(`${canonical}/${locale}${suffix}`), `Excluded route leaked: ${suffix}`);
  }
}
pass(
  `sitemap localized URL uniqueness, reciprocal alternates and fixed routes (${entries.size} URLs)`,
);
const cms = await request(api, "/api/v1/public/page-sitemap");
noStore(cms.res);
const result = JSON.parse(cms.body);
assert.equal(result.success, true);
assert.ok(Array.isArray(result.data) && result.data.length <= 200);
for (const item of result.data) {
  assert.deepEqual(Object.keys(item).sort(), ["en", "tr"]);
  assert.ok(item.en || item.tr);
  for (const locale of ["en", "tr"]) {
    if (item[locale] === null) continue;
    assert.match(item[locale], /^[a-z0-9-]+$/);
    assert.ok(
      entries.has(`${canonical}/${locale}/${item[locale]}`),
      "Published CMS entry absent from sitemap; pause concurrent editing",
    );
  }
}
pass("public CMS sitemap contract and Web consistency");
await request(api, "/api/v1/public/page-sitemap?unexpected=1", 400);
pass("unexpected sitemap query rejected");
if (fixture) {
  for (const [en, tr] of [
    ["corp-013-fixture-privacy", "corp-013-fixture-gizlilik"],
    ["corp-013-fixture-cookie", "corp-013-fixture-cerez"],
  ]) {
    assert.deepEqual(
      entries.get(`${canonical}/en/${en}`),
      new Map([
        ["en", `${canonical}/en/${en}`],
        ["tr", `${canonical}/tr/${tr}`],
        ["x-default", `${canonical}/en/${en}`],
      ]),
    );
    for (const [locale, slug] of [
      ["en", en],
      ["tr", tr],
    ]) {
      const path = `/${locale}/${slug}`;
      const { body } = await request(web, path);
      canonicalTag(body, path);
      checkJsonLd(body, "WebPage", canonical + path);
      assert.deepEqual(languages(body), entries.get(canonical + path));
    }
    pass(`published bilingual fixture ${en}`);
  }
} else console.log("[PUBLIC_SEO_HTTP] INFO: CI-only fixture checks not requested");
if (process.env.SEO_EXPECT_EXCLUDED_PATHS) {
  for (const path of process.env.SEO_EXPECT_EXCLUDED_PATHS.split(",")) {
    assert.match(path, /^\/(en|tr)(\/[a-z0-9-]+)+$/);
    assert.ok(!entries.has(canonical + path), `Excluded content leaked: ${path}`);
  }
  pass("explicit excluded content absent from sitemap");
}
console.log(
  `[PUBLIC_SEO_HTTP] PASS: ${checks} check groups (read-only HTTP/SSR; not browser or load testing)`,
);
