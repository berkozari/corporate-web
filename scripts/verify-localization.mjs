import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync } from "node:fs";

let passed = 0;

function has(path) {
  assert.ok(existsSync(path), `Missing file: ${path}`);
}

function contains(path, ...tokens) {
  has(path);

  const content = readFileSync(path, "utf8");

  for (const token of tokens) {
    assert.ok(content.includes(token), `Missing ${token} in ${path}`);
  }
}

function check(label, action) {
  action();
  passed++;
  console.log(`[LOCALIZATION] PASS: ${label}`);
}

const contracts = "packages/contracts/src/";
const api = "apps/api/src/";
const admin = "apps/admin/src/features/pages/";
const web = "apps/web/src/";

check("Locale architecture and contracts", () => {
  contains(contracts + "locales.ts", "SITE_LOCALES", "DEFAULT_SITE_LOCALE", "siteLocaleSchema");

  contains(
    contracts + "index.ts",
    "locales.js",
    "page-translations.js",
    "block-translations.js",
    "public-pages.js",
    "publication-readiness.js",
  );
});

check("Translation database models", () => {
  contains(
    "apps/api/prisma/schema.prisma",
    "model PageTranslation",
    "model PageBlockTranslation",
    "page_translations",
    "page_block_translations",
  );

  has("apps/api/prisma/migrations/20261209040000_localization_foundation/migration.sql");
});

check("Next.js locale routing and catalogs", () => {
  has("apps/web/messages/en.json");
  has("apps/web/messages/tr.json");
  has(web + "i18n/request.ts");
  has(web + "i18n/navigation.ts");
  has(web + "proxy.ts");
  has(web + "app/[locale]/layout.tsx");

  contains(web + "i18n/routing.ts", "defineRouting", "localePrefix");
});

check("Page and block translation API", () => {
  has(api + "modules/localization/translation.repository.ts");
  has(api + "modules/localization/block-translation.repository.ts");

  contains(api + "routes/page.routes.ts", "translations");
  contains(api + "routes/block.routes.ts", "block-translations");

  contains(
    api + "modules/page-builder/block-media.ts",
    "translatedBlockMediaOwnerKey",
    "detachAllBlockMedia",
  );
});

check("Admin translation management", () => {
  has(admin + "components/PageTranslationManager.tsx");
  has(admin + "components/BlockTranslationManager.tsx");
  has(admin + "components/PublicationReadiness.tsx");

  contains(admin + "components/PageEditor.tsx", "PageTranslationManager", "PublicationReadiness");

  contains(admin + "components/PageBuilder.tsx", "BlockTranslationManager");
});

check("Public content resolution and metadata", () => {
  has(api + "modules/localization/public-page.repository.ts");

  contains(api + "routes/public-page.routes.ts", "/public/pages/:locale/:slug", "no-store");

  contains(web + "app/[locale]/[slug]/page.tsx", "generateMetadata", "force-dynamic");

  contains(
    web + "features/pages/services/public-pages.api.ts",
    "no-store",
    "publicPageResponseSchema",
  );

  has(web + "features/pages/utils/page-metadata.ts");
});

check("Transactional publication readiness", () => {
  contains(
    api + "modules/pages/page-publication.repository.ts",
    "FOR UPDATE",
    "assertLocalizedPublicationReady",
  );

  contains(
    api + "modules/page-builder/block-publication.ts",
    "inspectPublicationReadiness",
    "assertLocalizedPublicationReady",
    "lockBlockMedia",
    "PAGE_TRANSLATION_NOT_READY",
  );

  contains(api + "routes/page.routes.ts", "publication-readiness");
});

check("Localization tests", () => {
  for (const path of [
    "apps/api/tests/unit/locales.test.ts",
    "apps/api/tests/unit/page-translations.test.ts",
    "apps/api/tests/unit/block-translations.test.ts",
    "apps/api/tests/unit/publication-readiness.test.ts",
    "apps/api/scripts/verify-page-translations.ts",
    "apps/api/scripts/verify-block-translations.ts",
    "apps/api/scripts/verify-public-pages.ts",
    "apps/api/scripts/verify-page-localization-readiness.ts",
    "apps/api/scripts/verify-page-localization-e2e.ts",
    "apps/admin/tests/integration/page-translation-manager.test.tsx",
    "apps/web/tests/i18n/messages.test.mjs",
    "apps/web/tests/i18n/routing.smoke.mjs",
    "apps/web/tests/i18n/page-metadata.test.mjs",
  ]) {
    has(path);
  }
});

check("Documentation and regression commands", () => {
  const scripts = JSON.parse(readFileSync("package.json", "utf8")).scripts;

  for (const name of [
    "localization:test:metadata",
    "localization:e2e",
    "localization:verify",
    "verify:localization",
  ]) {
    assert.ok(scripts[name], `Missing script: ${name}`);
  }

  has("scripts/localization-regression.mjs");

  const decisions = readdirSync("docs/adr");

  for (let adr = 62; adr <= 70; adr++) {
    assert.ok(decisions.some((name) => name.startsWith(String(adr).padStart(4, "0") + "-")));
  }
});

check("CI integration", () => {
  contains(".github/workflows/ci.yml", "pnpm verify:localization", "pnpm localization:verify");
});

console.log(`[LOCALIZATION] PASS: ${passed}/10 static groups (not a runtime or security proof)`);
