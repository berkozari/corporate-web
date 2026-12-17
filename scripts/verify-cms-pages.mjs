import assert from "node:assert/strict";
import { readFileSync, existsSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { join } from "node:path";
const root = fileURLToPath(new URL("../", import.meta.url));
const read = (p) => readFileSync(join(root, p), "utf8");
const has = (p) => assert.ok(existsSync(join(root, p)), `Missing ${p}`);
const contains = (p, ...tokens) => {
  const text = read(p);
  for (const token of tokens) assert.ok(text.includes(token), `${p}: missing ${token}`);
};
let passed = 0;
function check(label, fn) {
  fn();
  passed++;
  console.log(`[CMS_PAGES] PASS: ${label}`);
}
const api = "apps/api/",
  admin = "apps/admin/",
  pages = api + "src/modules/pages/";
check("Schema and migrations", () => {
  contains(
    api + "prisma/schema.prisma",
    "model Page",
    "enum PageStatus",
    "idx_media_references_owner_key",
  );
  for (const name of [
    "20261209010000_cms_page_foundation",
    "20261209020000_page_media_reference_lookup",
  ])
    has(api + `prisma/migrations/${name}/migration.sql`);
});
check("Domain and repository boundaries", () => {
  for (const file of [
    "page-domain.ts",
    "page-input.ts",
    "page-repository.ts",
    "prisma-page.repository.ts",
    "page.service.ts",
  ])
    has(pages + file);
  contains(pages + "prisma-page.repository.ts", "detachPageMedia");
});
check("Shared contracts and routes", () => {
  contains(
    "packages/contracts/src/pages.ts",
    "createPageSchema",
    "pageDetailResponseSchema",
    "pageSlugAvailabilityResponseSchema",
    "updatePageSeoSchema",
    "pageMediaResponseSchema",
  );
  contains(
    api + "src/routes/page.routes.ts",
    "/admin/pages",
    "/admin/pages/slug-availability",
    "/admin/pages/:id/publish",
    "/admin/pages/:id/unpublish",
    "/admin/pages/:id/seo",
    "/admin/pages/:id/media",
    "pages:publish",
  );
  contains(
    api + "src/constants/permissions.ts",
    "pages:read",
    "pages:create",
    "pages:update",
    "pages:delete",
    "pages:publish",
  );
});
check("Publication, SEO and media services", () => {
  for (const file of [
    "page-slug.service.ts",
    "page-publication.repository.ts",
    "page-publication.service.ts",
    "page-seo.service.ts",
    "page-media.service.ts",
  ])
    has(pages + file);
  contains(pages + "page-publication.service.ts", "getPublishedBySlug", "getPublishedSeoBySlug");
  contains(pages + "page-media.service.ts", "detachPageMedia", "attachMediaReference");
});
check("Admin editor and regression suites", () => {
  for (const file of ["PageEditor.tsx", "PageList.tsx", "PageMediaFields.tsx"])
    has(admin + "src/features/pages/components/" + file);
  for (const file of [
    "tests/unit/page-list.test.ts",
    "tests/unit/page-editor.test.ts",
    "tests/integration/page-editor-form.test.tsx",
  ])
    has(admin + file);
  for (const file of [
    "page-domain.test.ts",
    "page.service.test.ts",
    "page-contracts.test.ts",
    "page-slug.test.ts",
    "page-publication.test.ts",
    "page-seo.test.ts",
    "page-media.test.ts",
  ])
    has(api + "tests/unit/" + file);
});
check("Isolated smoke scripts", () => {
  const scripts = JSON.parse(read(api + "package.json")).scripts;
  for (const name of ["crud", "slug", "publication", "seo", "media-http"]) {
    assert.equal(scripts[`pages:smoke:${name}`], `node scripts/run-page-http-smoke.mjs ${name}`);
    contains(api + `scripts/verify-page-${name}.ts`, "PAGE_SMOKE_CSRF_KEY");
  }
  contains(api + "src/lib/login-rate-limit.ts", "env.AUTH_CSRF_SECRET", "createHmac");
});
check("OpenAPI and documentation", () => {
  contains(
    api + "src/docs/page.openapi.ts",
    "/api/v1/admin/pages",
    "/api/v1/admin/pages/{id}/media",
  );
  for (let i = 44; i <= 52; i++)
    assert.ok(
      readdirSync(join(root, "docs/adr")).some((name) =>
        name.startsWith(String(i).padStart(4, "0") + "-"),
      ),
    );
});
check("Regression and CI wiring", () => {
  contains(
    ".github/workflows/ci.yml",
    "pnpm verify:cms-pages",
    "pnpm pages:verify",
    "pnpm pages:test:smoke-env",
  );
  const scripts = JSON.parse(read("package.json")).scripts;
  assert.equal(scripts["pages:verify"], "node scripts/pages-regression.mjs");
  assert.equal(scripts["verify:cms-pages"], "node scripts/verify-cms-pages.mjs");
  has("scripts/page-smoke-env.test.mjs");
});
console.log(`[CMS_PAGES] PASS: ${passed}/8 static groups (not a runtime or security proof)`);
