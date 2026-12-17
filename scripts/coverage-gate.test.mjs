import assert from "node:assert/strict";
import test from "node:test";
import { evaluateCoverage, floors } from "./coverage-gate.mjs";

function fixture() {
  return {
    workspaces: Object.entries(floors).map(([workspace, limits]) => ({
      workspace,
      sourceFiles: 1,
      totals: Object.fromEntries(
        Object.entries(limits).map(([metric, minimum]) => [
          metric,
          { total: 10000, covered: minimum * 100 },
        ]),
      ),
    })),
  };
}
test("accepts exact measured-baseline floors across all five workspaces", () => {
  assert.equal(evaluateCoverage(fixture()).pass, true);
});
test("rejects a regression even if displayed percentage rounds to the floor", () => {
  const report = fixture();
  report.workspaces[0].totals.lines.total = 100000;
  report.workspaces[0].totals.lines.covered = 88999;
  const result = evaluateCoverage(report);
  assert.equal(result.results[0].metrics[0].pct, 89);
  assert.equal(result.pass, false);
});
test("rejects missing and duplicate workspaces", () => {
  const report = fixture();
  report.workspaces.pop();
  assert.throws(() => evaluateCoverage(report), /Incomplete/);
  report.workspaces.push(report.workspaces[0]);
  assert.throws(() => evaluateCoverage(report), /duplicate/);
});
test("rejects empty and invalid counters", () => {
  for (const value of [
    { total: 0, covered: 0 },
    { total: 100, covered: 101 },
    { total: 100, covered: -1 },
  ]) {
    const report = fixture();
    report.workspaces[0].totals.lines = value;
    assert.throws(() => evaluateCoverage(report), /Invalid coverage/);
  }
});
