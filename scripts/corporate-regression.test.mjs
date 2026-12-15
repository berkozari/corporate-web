import assert from "node:assert/strict";
import test from "node:test";
import { runStages, stages } from "./corporate-regression.mjs";

const quiet = () => {};
test("runs all 25 distinct stages in dependency order", () => {
  const calls = [];
  assert.equal(
    runStages((name) => {
      calls.push(name);
      return { status: 0 };
    }, quiet),
    0,
  );
  assert.deepEqual(calls, stages);
  assert.equal(new Set(stages).size, 25);
  assert.equal(stages[0], "build:contracts");
  assert.equal(stages.at(-1), "corporate:e2e");
});
test("migration failure prevents all subsequent tests", () => {
  const calls = [];
  assert.equal(
    runStages((name) => {
      calls.push(name);
      return { status: name === "db:migrate:status" ? 1 : 0 };
    }, quiet),
    1,
  );
  assert.deepEqual(calls, stages.slice(0, 2));
});
test("a later smoke failure prevents the E2E", () => {
  const calls = [];
  assert.equal(
    runStages((name) => {
      calls.push(name);
      return { status: name === "corporate:smoke:editorial" ? 1 : 0 };
    }, quiet),
    1,
  );
  assert.equal(calls.at(-1), "corporate:smoke:editorial");
  assert.ok(!calls.includes("corporate:e2e"));
});
test("signals, missing results, spawn errors and exceptions fail closed", () => {
  for (const run of [
    () => ({ status: null, signal: "SIGTERM" }),
    () => undefined,
    () => ({ status: null, error: new Error("spawn failed") }),
    () => {
      throw new Error("launch failed");
    },
  ]) {
    let count = 0;
    assert.equal(
      runStages(() => {
        count++;
        return run();
      }, quiet),
      1,
    );
    assert.equal(count, 1);
  }
});
