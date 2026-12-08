import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { join } from "node:path";
const root = fileURLToPath(new URL("../", import.meta.url));
const read = (file) => readFileSync(join(root, file), "utf8");
const has = (file) => existsSync(join(root, file));
let passed = 0;
function check(label, fn) {
  fn();
  passed++;
  console.log(`[CORP_005] PASS: ${label}`);
}
const scripts = JSON.parse(read("package.json")).scripts;
check("Unified development workers and independent commands", () => {
  assert.equal(scripts["worker:dev"], "pnpm build:contracts && node scripts/dev-workers.mjs");
  assert.ok(scripts["worker:system"] && scripts["worker:system"] !== scripts["worker:dev"]);
  assert.ok(scripts["worker:media"].includes("media:worker"));
});
check("All media smoke commands", () => {
  for (const name of [
    "db:smoke:media-models",
    "storage:init",
    "storage:smoke",
    "storage:smoke:upload",
    "media:smoke:upload",
    "media:smoke:lifecycle",
    "media:smoke:processing",
    "media:smoke:queue",
    "media:smoke:library",
    "storage:cors:admin",
    "media:smoke:deletion",
  ])
    assert.ok(scripts[name], name);
  assert.equal(scripts["media:verify"], "node scripts/media-regression.mjs");
});
check("Media schema and migration history", () => {
  const schema = read("apps/api/prisma/schema.prisma");
  for (const model of ["MediaAsset", "MediaVariant", "MediaReference"])
    assert.match(schema, new RegExp(`model ${model}\\s*\\{`));
  for (const migration of [
    "20261208180000_media_asset_foundation",
    "20261208200000_media_staging_cleanup",
    "20261208220000_media_variants",
    "20261208230000_media_processing_leases",
    "20261209000000_media_references",
  ])
    assert.ok(has(`apps/api/prisma/migrations/${migration}/migration.sql`), migration);
});
check("Library route permissions declared", () => {
  const routes = read("apps/api/src/routes/media-library.routes.ts");
  for (const permission of ["media:read", "media:update", "media:delete"])
    assert.ok(routes.includes(permission), permission);
  assert.ok(read("apps/api/src/routes/media-upload.routes.ts").includes("media:upload"));
});
check("Production library has no selection demo", () => {
  const file = read("apps/admin/src/features/media/components/MediaLibrary.tsx");
  assert.doesNotMatch(file, /MediaSelectionDemo/);
  assert.match(file, /DeleteMediaAction/);
  assert.doesNotMatch(
    read("apps/admin/src/features/media/components/MediaActions.tsx"),
    /MediaSelectionDemo/,
  );
});
check("Reusable picker and tests retained", () => {
  for (const file of [
    "apps/admin/src/features/media/components/MediaPicker.tsx",
    "apps/admin/src/features/media/utils/media-selection.ts",
    "apps/admin/tests/unit/media-selection.test.ts",
    "apps/admin/tests/integration/media-picker.test.tsx",
  ])
    assert.ok(has(file), file);
});
check("Seven documented media operations", () => {
  const spec = JSON.parse(read("apps/api/docs/openapi/openapi.json"));
  for (const [path, method] of [
    ["", "get"],
    ["/{id}", "get"],
    ["/{id}", "patch"],
    ["/{id}", "delete"],
    ["/{id}/preview", "get"],
    ["/uploads", "post"],
    ["/uploads/{id}/complete", "post"],
  ]) {
    const operation = spec.paths[`/api/v1/admin/media${path}`]?.[method];
    assert.ok(operation, `${method} ${path}`);
    assert.ok(
      operation.security?.some((entry) => Object.hasOwn(entry, "BearerAuth")),
      `${method} ${path}: bearer security`,
    );
  }
});
check("CI includes static and runtime verification", () => {
  const ci = read(".github/workflows/ci.yml");
  for (const name of ["pnpm verify:corp-005", "pnpm media:verify"])
    assert.equal(
      ci.split("\n").filter((line) => [name, `run: ${name}`].includes(line.trim())).length,
      1,
      name,
    );
});
console.log(`[CORP_005] PASS: ${passed}/${passed} static check groups (not a security proof)`);
