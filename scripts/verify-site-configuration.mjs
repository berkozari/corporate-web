import assert from "node:assert/strict";
import fs from "node:fs";
const required = [
  "packages/contracts/src/navigation-management.ts",
  "packages/contracts/src/site-configuration.ts",
  "packages/contracts/src/legal-consent.ts",
  "packages/contracts/src/public-site-configuration.ts",
  "apps/api/src/modules/navigation/navigation.repository.ts",
  "apps/api/src/modules/site-configuration/site-configuration.repository.ts",
  "apps/api/src/modules/site-configuration/site-legal-consent.repository.ts",
  "apps/api/src/modules/site-configuration/public-site.repository.ts",
  "apps/api/src/routes/public-site.routes.ts",
  "apps/api/src/routes/site-legal-consent.routes.ts",
  "apps/api/src/docs/public-site.openapi.ts",
  "apps/api/scripts/verify-navigation-models.mjs",
  "apps/api/scripts/verify-navigation-repository.mjs",
  "apps/api/scripts/verify-site-configuration.mjs",
  "apps/api/scripts/verify-public-site.mjs",
  "apps/api/scripts/verify-site-cross-module.mjs",
  "apps/api/scripts/verify-site-http.mjs",
  "apps/admin/src/features/site-configuration/components/LegalConsentEditor.tsx",
  "apps/admin/src/features/site-configuration/components/SiteConfigurationEditor.tsx",
  "apps/web/src/features/site-configuration/components/SiteNavigation.tsx",
  "apps/web/src/features/site-configuration/components/CookiePreferences.tsx",
  "apps/web/src/app/api/public-branding/[kind]/route.ts",
  "apps/web/public/default-site-favicon.ico",
  "docs/adr/0120-navigation-site-configuration-regression.md",
  "docs/navigation-site-configuration.md",
];
for (const file of required)
  assert.ok(fs.statSync(file).isFile(), `Missing required file: ${file}`);
assert.ok(
  !fs.existsSync("apps/web/src/app/favicon.ico"),
  "File-based favicon overrides managed favicon",
);
const scripts = JSON.parse(fs.readFileSync("package.json", "utf8")).scripts;
for (const key of [
  "db:smoke:navigation-models",
  "navigation:smoke:repository",
  "site-config:smoke:repository",
  "site-public:smoke:repository",
  "site-public:test:contracts",
  "site-public:test:api",
  "site-public:test:web",
  "site:verify:http",
  "site:fixture:ci",
  "verify:site-configuration",
])
  assert.equal(typeof scripts[key], "string", `Missing script: ${key}`);
const workflow = fs.readFileSync(".github/workflows/ci.yml", "utf8");
for (const marker of [
  "navigation-site-runtime:",
  "pnpm verify:site-configuration",
  "pnpm db:smoke:navigation-models",
  "pnpm navigation:smoke:repository",
  "pnpm site-config:smoke:repository",
  "pnpm site-public:smoke:repository",
  "pnpm site:fixture:ci",
  "pnpm site:verify:http",
  "needs.navigation-site-runtime.result",
  '"$SITE_RESULT" != "success"',
])
  assert.ok(workflow.includes(marker), `Missing CI marker: ${marker}`);
console.log(
  `[SITE_CONFIGURATION_INVENTORY] PASS: ${required.length} required files, scripts and CI wiring`,
);
