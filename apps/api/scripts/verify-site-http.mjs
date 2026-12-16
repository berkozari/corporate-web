import assert from "node:assert/strict";
import { URL } from "node:url";
import { publicSiteConfigurationResponseSchema } from "@corporate-web/contracts";

// Read-only end-to-end check of the running API and rendered Next.js HTML.
// No authentication credentials, cookies or private settings are printed.
function origin(value) {
  const url = new URL(value);
  assert.equal(url.protocol, "http:");
  assert.ok(["localhost", "127.0.0.1", "[::1]"].includes(url.hostname));
  assert.equal(url.pathname, "/");
  assert.ok(!url.username && !url.password && !url.search && !url.hash);
  return url;
}
const api = origin(process.env.SITE_SMOKE_API_ORIGIN ?? "http://127.0.0.1:4000");
const web = origin(process.env.SITE_SMOKE_WEB_ORIGIN ?? "http://127.0.0.1:3000");
const fixture = process.env.SITE_EXPECT_CI_FIXTURE === "true";
const configured = fixture || process.env.SITE_REQUIRE_CONFIGURED === "true";
let checks = 0;
function pass(label) {
  checks++;
  console.log(`[SITE_HTTP] PASS: ${label}`);
}
function request(base, path) {
  return fetch(new URL(path, base), {
    redirect: "error",
    cache: "no-store",
    signal: AbortSignal.timeout(25000),
  });
}
function noStore(response) {
  assert.match(response.headers.get("cache-control") ?? "", /(?:^|,\s*)no-store(?:,|$)/i);
}
function escapeHtml(text) {
  return text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#x27;");
}
const labels = {
  en: {
    HEADER: "Content",
    FOOTER: "Footer navigation",
    UTILITY: "Utility navigation",
    legal: "Legal pages",
    consent: "Cookie preferences",
  },
  tr: {
    HEADER: "İçerik",
    FOOTER: "Alt menü",
    UTILITY: "Yardımcı menü",
    legal: "Hukuki metinler",
    consent: "Çerez tercihleri",
  },
};
function nav(html, label) {
  return (
    (html.match(/<nav\b[^>]*>[\s\S]*?<\/nav>/g) ?? []).find((value) =>
      value.includes(`aria-label="${label}"`),
    ) ?? ""
  );
}
const states = [];
for (const locale of ["en", "tr"]) {
  const response = await request(api, `/api/v1/public/site-configuration/${locale}`);
  assert.equal(response.status, 200);
  noStore(response);
  const state = publicSiteConfigurationResponseSchema.parse(await response.json()).data;
  assert.equal(state.locale, locale);
  if (configured)
    assert.ok(
      state.settings && state.legal,
      "Create both managed settings in Admin before this check",
    );
  if (fixture) {
    assert.equal(state.settings.siteName, `CORP-013 fixture ${locale.toUpperCase()}`);
    assert.equal(state.menus.HEADER.length, locale === "en" ? 3 : 2);
    assert.equal(state.legal.links.length, 2);
  }
  states.push(state);
  pass(`${locale} public JSON contract and no-store`);
  const page = await request(web, `/${locale}`);
  assert.equal(page.status, 200);
  noStore(page);
  const html = await page.text();
  assert.ok(html.includes(`<html lang="${locale}"`), "Localized HTML expected");
  assert.match(html, /<header\b/);
  assert.match(html, /<footer\b/);
  assert.ok(html.includes(`data-site-theme="${state.settings?.branding.theme ?? "system"}"`));
  if (state.settings) {
    assert.ok(
      html.includes(escapeHtml(state.settings.siteName)),
      "Site name absent in rendered HTML",
    );
    if (state.settings.branding.hasLogo) assert.ok(html.includes("/api/public-branding/logo"));
    if (state.settings.branding.hasFavicon)
      assert.ok(html.includes("/api/public-branding/favicon"));
  }
  for (const location of ["HEADER", "FOOTER", "UTILITY"]) {
    const menu = nav(html, labels[locale][location]);
    assert.equal(
      Boolean(menu),
      state.menus[location].length > 0,
      `${locale} ${location} navigation visibility`,
    );
    for (const item of state.menus[location]) {
      if (item.kind === "INTERNAL")
        assert.ok(
          menu.includes(`href="${escapeHtml(item.href)}"`),
          `${locale} ${location} link missing`,
        );
    }
  }
  if (state.legal) {
    const legal = nav(html, labels[locale].legal);
    for (const link of state.legal.links)
      assert.ok(legal.includes(`href="${escapeHtml(link.href)}"`));
    assert.ok(
      html.includes(`aria-label="${labels[locale].consent}"`),
      "First-visit consent panel missing from SSR HTML",
    );
  } else {
    console.log(
      `[SITE_HTTP] INFO: ${locale} legal configuration absent; consent markup check not applicable`,
    );
  }
  pass(`${locale} Next.js HTML matches public configuration`);
}
if (states.every((state) => state.legal))
  assert.equal(states[0].legal.policyVersion, states[1].legal.policyVersion);
pass("policy identity consistent between locales when configured");
for (const path of [
  "/api/v1/admin/site-configuration",
  "/api/v1/admin/site-legal-consent",
  "/api/v1/admin/navigation/menus",
]) {
  const result = await request(api, path);
  assert.equal(result.status, 401, "Unauthenticated admin endpoint must be denied");
  await result.body?.cancel();
}
pass("unauthenticated admin endpoints denied");
for (const path of ["/api/v1/public/site-configuration/xx", "/api/v1/public/branding/unknown"]) {
  const result = await request(api, path);
  assert.equal(result.status, 404);
  await result.body?.cancel();
}
pass("invalid locale and branding role denied");
for (const kind of ["logo", "favicon"]) {
  const active =
    kind === "logo"
      ? states[0].settings?.branding.hasLogo
      : states[0].settings?.branding.hasFavicon;
  for (const [base, path] of [
    [api, `/api/v1/public/branding/${kind}`],
    [web, `/api/public-branding/${kind}`],
  ]) {
    const result = await request(base, path);
    noStore(result);
    assert.equal(
      result.status,
      active ? 200 : 404,
      `${kind} public delivery inconsistent with configuration`,
    );
    if (active) {
      assert.equal(result.headers.get("content-type"), "image/webp");
      const bytes = Buffer.from(await result.arrayBuffer());
      assert.ok(bytes.length >= 12 && bytes.length <= 8 * 1024 * 1024);
      assert.equal(bytes.subarray(0, 4).toString(), "RIFF");
      assert.equal(bytes.subarray(8, 12).toString(), "WEBP");
    } else await result.body?.cancel();
  }
  pass(`${kind} API and Web proxy availability`);
}
assert.equal(checks, 9);
console.log(
  `[SITE_HTTP] PASS: ${checks}/9 checks (read-only, HTTP/SSR; not a browser automation test)`,
);
