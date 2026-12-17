import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { coverage, inventory, summarizeWorkspace } from "./test-quality.mjs";

const scopes = [
  "packages/contracts/tests",
  "apps/api/tests",
  "apps/worker/tests",
  "apps/admin/tests",
  "apps/web/tests",
  "scripts",
];
const workspace = "apps/api";
const record = (lines, branches) => ({
  lines,
  branches,
  statements: lines,
  functions: { total: 0, covered: 0 },
});

function fixture(fn) {
  const root = mkdtempSync(path.join(os.tmpdir(), "test-quality-"));
  try {
    for (const scope of scopes) mkdirSync(path.join(root, scope), { recursive: true });
    fn(root);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

test("inventory counts files, not configs, helpers or runtime smoke scripts", () => {
  fixture((root) => {
    mkdirSync(path.join(root, workspace, "tests/unit"));
    writeFileSync(path.join(root, workspace, "tests/unit/a.test.ts"), "");
    writeFileSync(path.join(root, workspace, "tests/unit/helper.ts"), "");
    writeFileSync(path.join(root, "scripts/check.test.mjs"), "");
    writeFileSync(path.join(root, "scripts/verify-runtime.mjs"), "");
    const result = inventory(root);
    assert.equal(result.totalFiles, 2);
    assert.equal(result.groups.find((group) => group.scope === "apps/api/tests").unit, 1);
  });
});

test("coverage summarizes actual counts and ranks uncovered branches", () => {
  fixture((root) => {
    const a = record({ total: 10, covered: 8 }, { total: 6, covered: 2 });
    const b = record({ total: 10, covered: 1 }, { total: 1, covered: 0 });
    const result = summarizeWorkspace(root, workspace, {
      total: record({ total: 20, covered: 9 }, { total: 7, covered: 2 }),
      [path.join(root, workspace, "src/a.ts")]: a,
      "src/b.ts": b,
    });
    assert.equal(result.totals.lines.pct, 45);
    assert.equal(result.totals.functions.pct, null);
    assert.equal(result.topGaps[0].file, "src/a.ts");
    assert.equal(result.sourceFiles, 2);
  });
});

test("coverage rejects missing, malformed and out-of-scope data", () => {
  fixture((root) => {
    assert.throws(() => coverage(root));
    assert.throws(() => summarizeWorkspace(root, workspace, { total: {} }), /Invalid coverage/);
    const valid = record({ total: 1, covered: 1 }, { total: 0, covered: 0 });
    assert.throws(() => summarizeWorkspace(root, workspace, { total: valid }), /Empty source/);
    assert.throws(
      () => summarizeWorkspace(root, workspace, { total: valid, "../other.ts": valid }),
      /outside source/,
    );
  });
});
