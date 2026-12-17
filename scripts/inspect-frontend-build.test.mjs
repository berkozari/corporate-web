import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { inspectAssets } from "./inspect-frontend-build.mjs";

function fixture(fn) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "frontend-build-"));
  try {
    fn(root);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
}

test("counts recognized nested assets but not source maps or symlinks", () => {
  fixture((root) => {
    fs.mkdirSync(path.join(root, "chunks"));
    fs.writeFileSync(path.join(root, "chunks/app.js"), "123456");
    fs.writeFileSync(path.join(root, "style.css"), "123");
    fs.writeFileSync(path.join(root, "font.woff2"), "12");
    fs.writeFileSync(path.join(root, "app.js.map"), "ignored");
    fs.symlinkSync(path.join(root, "chunks/app.js"), path.join(root, "alias.js"));
    const result = inspectAssets(root);
    assert.equal(result.totalFiles, 3);
    assert.equal(result.totalBytes, 11);
    assert.deepEqual(result.totals.javascript, { files: 1, bytes: 6 });
    assert.equal(result.largest[0].file, path.join("chunks", "app.js"));
  });
});

test("rejects empty or missing build output", () => {
  fixture((root) => {
    assert.throws(() => inspectAssets(root), /No JavaScript/);
    assert.throws(() => inspectAssets(path.join(root, "absent")));
  });
});
