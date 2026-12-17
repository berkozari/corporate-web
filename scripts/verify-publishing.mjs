import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { stages } from "./publishing-regression.mjs";
const path = (name) => new URL(`../${name}`, import.meta.url);
const read = (name) => readFileSync(path(name), "utf8");
const root = JSON.parse(read("package.json"));
const api = JSON.parse(read("apps/api/package.json"));
const verify = (label, fn) => {
  fn();
  console.log(`[PUBLISHING] PASS: ${label}`);
};
verify("Regression inventory", () => {
  assert.equal(new Set(stages).size, 22);
  for (const name of [
    ...stages,
    "publishing:verify",
    "verify:publishing",
    "publishing:test:regression",
  ])
    assert.ok(root.scripts[name], name);
});
verify("Migration inventory", () => {
  for (const migration of [
    "20261215090000_publishing_foundation",
    "20261215100000_editorial_workflow",
    "20261215110000_revision_preview",
    "20261215120000_publication_outbox",
    "20261215130000_publication_execution_recovery",
    "20261215140000_revision_lifecycle",
  ])
    assert.ok(existsSync(path(`apps/api/prisma/migrations/${migration}/migration.sql`)), migration);
});
verify("Isolated smoke registry", () => {
  const runner = read("apps/api/scripts/run-page-http-smoke.mjs");
  for (const name of [
    "revision-workflow",
    "revision-publication",
    "revision-preview",
    "revision-schedule",
    "revision-outbox",
    "revision-recovery",
    "revision-lifecycle",
    "publishing-e2e",
  ]) {
    assert.ok(runner.includes(`"${name}"`) || runner.includes(`'${name}'`), name);
    assert.ok(existsSync(path(`apps/api/scripts/verify-page-${name}.ts`)), name);
    assert.ok(api.scripts[`pages:smoke:${name}`], name);
  }
});
verify("Worker and admin entrypoints", () => {
  assert.ok(api.scripts["publishing:worker"] && api.scripts["publishing:worker:start"]);
  assert.ok(existsSync(path("apps/api/src/workers/publication.worker.ts")));
  assert.ok(
    read("apps/admin/src/features/pages/components/PageEditor.tsx").includes("PublishingWorkspace"),
  );
});
verify("CI integration", () => {
  const ci = read(".github/workflows/ci.yml");
  for (const name of ["verify:publishing", "publishing:test:regression", "publishing:verify"])
    assert.match(ci, new RegExp(`^\\s*(?:run:\\s*)?pnpm ${name}\\s*$`, "m"));
});
verify("Documentation and E2E", () => {
  for (const file of [
    "docs/system-architecture.md",
    "docs/adr/0080-publishing-workflow-verification.md",
    "apps/api/scripts/verify-page-publishing-e2e.ts",
  ])
    assert.ok(existsSync(path(file)), file);
});
console.log("[PUBLISHING] 6/6 static checks passed (not runtime or security proof)");
