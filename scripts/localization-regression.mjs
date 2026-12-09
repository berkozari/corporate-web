import { spawnSync } from "node:child_process";

const steps = [
  ["Contracts build", ["--filter", "@corporate-web/contracts", "build"]],
  ["Locale catalogs", ["--filter", "@corporate-web/web", "test:i18n"]],
  ["Metadata unit tests", ["localization:test:metadata"]],
  ["Translation database models", ["db:smoke:translation-models"]],
  ["Page translation API", ["pages:smoke:translations"]],
  ["Block translation API", ["pages:smoke:block-translations"]],
  ["Public localized API", ["pages:smoke:public"]],
  ["Publication readiness", ["pages:smoke:localization-readiness"]],
  ["Production Web E2E", ["localization:e2e"]],
];

let passed = 0;

for (const [label, args] of steps) {
  console.log(`\n[LOCALIZATION_REGRESSION] Running: ${label}`);

  const result = spawnSync("pnpm", args, {
    stdio: "inherit",
    env: process.env,
  });

  if (result.error || result.status !== 0) {
    console.error(`[LOCALIZATION_REGRESSION] FAIL: ${label}; ${passed}/${steps.length} completed`);

    process.exit(result.status || 1);
  }

  passed++;
}

console.log(`[LOCALIZATION_REGRESSION] PASS: ${passed}/${steps.length} stages`);
