import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const root = new URL("../", import.meta.url);

function read(file) {
  return readFileSync(new URL(file, root), "utf8");
}

const pkg = JSON.parse(read("package.json"));

const requiredFiles = [
  "apps/api/prisma/migrations/20261216090000_contact_career_foundation/migration.sql",
  "apps/api/prisma/migrations/20261216120000_email_outbox/migration.sql",
  "apps/api/src/modules/contact/contact-submission.service.ts",
  "apps/api/src/modules/contact/contact-management.service.ts",
  "apps/api/src/modules/contact/contact-abuse.ts",
  "apps/api/src/modules/career/job-opening.repository.ts",
  "apps/api/src/modules/career/job-application-submission.ts",
  "apps/api/src/modules/career/career-cv-storage.ts",
  "apps/api/src/modules/email/email-outbox.ts",
  "apps/api/src/workers/email.worker.ts",
  "apps/api/src/modules/retention/retention-policy.ts",
  "apps/api/src/modules/retention/retention.service.ts",
  "apps/api/tests/unit/retention-policy.test.ts",
  "apps/api/tests/unit/retention-safety.test.ts",
  "apps/api/scripts/verify-contact-career-retention.ts",
  "apps/api/scripts/verify-career-retention.ts",
  "apps/admin/tests/integration/contact-career-ui.test.tsx",
  "apps/web/tests/integration/public-submission-form.test.tsx",
  "apps/web/vitest.config.ts",
  "scripts/contact-career-regression.mjs",
  "scripts/contact-career-regression.test.mjs",
  "docs/adr/0111-contact-career-data-retention.md",
  "docs/adr/0112-contact-career-test-isolation.md",
];

const requiredScripts = [
  "contact-career:test:contracts",
  "contact:test:submission",
  "contact:test:abuse",
  "contact:test:management",
  "career:test:jobs",
  "career:test:applications",
  "email:test",
  "email:test:outbox",
  "contact-career:test:retention",
  "contact-career:smoke:retention",
  "career:smoke:retention",
  "contact-career:test:ui",
  "contact-career:test:regression",
  "contact-career:verify",
];

let completed = 0;

function check(label, verify) {
  verify();
  completed += 1;
  console.log(`[CONTACT_CAREER] PASS: ${label}`);
}

try {
  check("Required source files", () => {
    for (const file of requiredFiles) {
      assert.ok(existsSync(fileURLToPath(new URL(file, root))), `Missing file: ${file}`);
    }
  });

  check("Required package scripts", () => {
    for (const script of requiredScripts) {
      assert.ok(pkg.scripts?.[script], `Missing script: ${script}`);
    }
  });

  check("Admin test isolation", () => {
    const source = read("apps/admin/tests/integration/contact-career-ui.test.tsx");

    assert.ok(!source.includes("web/src/"));
    assert.ok(!source.includes('describe("Public submission form"'));
  });

  check("Web test isolation", () => {
    const source = read("apps/web/tests/integration/public-submission-form.test.tsx");

    assert.ok(!source.includes("admin/src/"));
    assert.ok(source.includes('describe("Public submission form"'));
  });

  check("Existing UI test coverage", () => {
    const admin = read("apps/admin/tests/integration/contact-career-ui.test.tsx");

    const web = read("apps/web/tests/integration/public-submission-form.test.tsx");

    assert.equal([...admin.matchAll(/\bit\("/g)].length, 6);
    assert.equal([...web.matchAll(/\bit\("/g)].length, 5);
  });

  check("React dependency alignment", () => {
    const admin = JSON.parse(read("apps/admin/package.json"));
    const web = JSON.parse(read("apps/web/package.json"));

    for (const dependency of ["react", "react-dom"]) {
      assert.ok(admin.dependencies[dependency]);
      assert.equal(admin.dependencies[dependency], web.dependencies[dependency]);
    }
  });

  check("Web workspace test integration", () => {
    const web = JSON.parse(read("apps/web/package.json"));

    assert.ok(web.scripts.test.includes("vitest run"));
    assert.ok(web.scripts.test.includes("test:i18n"));
  });

  check("Regression runner integration", () => {
    const source = read("scripts/contact-career-regression.mjs");

    assert.ok(source.includes('"contact-career:test:regression"'));
    assert.ok(source.includes('"contact-career:smoke:retention"'));
    assert.ok(source.includes('"career:smoke:retention"'));
  });

  console.log(`[CONTACT_CAREER] PASS: ${completed}/8 checks`);
} catch (error) {
  console.error("[CONTACT_CAREER] FAIL:", error instanceof Error ? error.message : "Unknown error");

  process.exitCode = 1;
}
