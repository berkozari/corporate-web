import assert from "node:assert/strict";
import test from "node:test";
import { summarizeBrowser } from "./browser-result-summary.mjs";
const fixture = () => ({
  stats: { expected: 4, unexpected: 0, flaky: 0, skipped: 0, duration: 500 },
  errors: [],
  suites: [{ private: "fixture password" }],
});
test("only publishes aggregate counters", () => {
  const result = summarizeBrowser(fixture());
  assert.equal(result.pass, true);
  assert.equal(JSON.stringify(result).includes("fixture password"), false);
});
test("rejects skips, retries, missing tests and global errors", () => {
  for (const stats of [{ skipped: 1 }, { flaky: 1 }, { unexpected: 1 }, { expected: 3 }]) {
    const report = fixture();
    Object.assign(report.stats, stats);
    assert.equal(summarizeBrowser(report).pass, false);
  }
  const report = fixture();
  report.errors.push({ message: "private detail" });
  assert.equal(summarizeBrowser(report).pass, false);
  assert.throws(() => summarizeBrowser({}), /Invalid/);
});
