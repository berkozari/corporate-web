# Public website and SEO (CORP-014)

## Architecture and scope

The public Next.js application uses localized EN/TR routes, shared layout and
content primitives, and the publication-aware public API. Canonical URLs and
language alternatives are derived from the configured `SITE_ORIGIN` and
published locale variants. See `adr/0123-public-seo-rendering.md` for the
rendering and sitemap decisions. Sitemap generation is dynamic and fails closed
with HTTP 503 when an upstream source fails or an enumeration limit is exceeded.
The current bounds are 200 CMS records, 400 blog results and 500 career results
per locale (CMS records are shared across locales). Do not treat robots.txt as
access control; private and staging deployments need separate access controls.

## Verification

From the repository root, with workspace dependencies and generated contracts
ready:

```sh
pnpm verify:corp-014
pnpm verify
```

Start local API and Web with the existing development commands. Ensure the Web
server has `SITE_ORIGIN=http://localhost:3000`; restart it after changing the
server environment. Keep content unchanged during the smoke check.

```sh
SEO_EXPECT_ORIGIN=http://localhost:3000 pnpm public-web:verify:http
SITE_REQUIRE_CONFIGURED=true pnpm site:verify:http
```

If the server uses different loopback ports, set `SITE_SMOKE_WEB_ORIGIN` and
`SITE_SMOKE_API_ORIGIN`. `SEO_EXPECT_ORIGIN` is the expected canonical origin,
not a network target. The check is read-only and accepts only loopback HTTP
network targets. The default expects indexing disabled; set
`SEO_EXPECT_INDEXING=true` only when the local Web server was restarted with
`SITE_INDEXING_ENABLED=true`. Restore disabled indexing after this local test.
Set `SEO_EXPECT_EXCLUDED_PATHS=/en/example-draft,/tr/ornek-taslak` to verify
specific synthetic draft/unpublished routes are absent from the sitemap. Use
actual local fixture slugs. This check alone does not prove the routes are
inaccessible; test their HTTP response separately.

The existing Navigation & Site Runtime CI job runs the public website unit
suite and HTTP/SSR smoke against its isolated fixtures and standalone build.
It also retains the CORP-013 HTTP smoke. Do not run `site:fixture:ci` against a
personal or production database. CI requires no external SEO service.

## Browser and release acceptance (record actual results)

- [ ] EN/TR home, CMS, blog detail and job opening render without console errors.
- [ ] Desktop/mobile navigation, language switch, focus visibility, Tab/Shift+Tab,
      Escape where applicable, and cookie preference interaction work.
- [ ] At 320, 768 and 1440 CSS pixels, pages do not have unintended horizontal
      overflow; check long headings, tables, images and gallery content.
- [ ] Inspect landmarks, heading order, form labels, accessible names, image alt
      text, and contrast; run a browser accessibility audit and review warnings.
- [ ] Inspect canonical/hreflang/JSON-LD on EN/TR home and translated content;
      verify no fallback alternate is invented for unavailable translations.
- [ ] Search/contact/preview retain intended noindex behavior; draft/unpublished
      content is absent from the sitemap and cannot be read via public endpoints.
- [ ] Test a synthetic publish/unpublish/republish cycle and missing locale.
- [ ] Verify default robots policy and explicit indexing opt-in locally.
- [ ] Verify sitemap 503 and localized error behavior on controlled API outage;
      restore API and confirm recovery. Never stop shared infrastructure.
- [ ] Inspect rendered rich content, unsafe URL handling and JSON-LD escaping;
      use synthetic data and existing security tests.
- [ ] Run Lighthouse on a local production build for EN/TR home and one CMS
      page; record mode, device, run date, LCP, CLS, TBT and audit findings.
      Local runs are lab data, not production Core Web Vitals or field INP.
- [ ] Final workspace verification, docs, Git diff review and GitHub CI pass.

HTTP smoke timings and decoded response sizes are diagnostic only; they are not
load-test results or enforced performance budgets. The lightweight tag checks
are intentionally scoped to generated HTML/XML and are not general parsers or
substitutes for browser accessibility, security or SEO audits. Record skipped
checks and outstanding findings; do not claim production readiness from CI
alone. Packages A–C were reported successful by the developer (C: 17/17 browser
acceptance); Package D local and CI results are pending until actually run.
