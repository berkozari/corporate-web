import assert from "node:assert/strict";
import test from "node:test";
import { runStages, stages } from "./publishing-regression.mjs";

test("runs every stage once in sequence", () => {
  const calls = [];
  assert.equal(
    runStages(
      (name) => {
        calls.push(name);
        return { status: 0 };
      },
      () => {},
    ),
    0,
  );
  assert.deepEqual(calls, stages);
  assert.equal(new Set(stages).size, stages.length);
});
test("fails closed at migration status without running smoke tests", () => {
  const calls = [];
  assert.equal(
    runStages(
      (name) => {
        calls.push(name);
        return { status: name === "db:migrate:status" ? 1 : 0 };
      },
      () => {},
    ),
    1,
  );
  assert.deepEqual(calls, stages.slice(0, 2));
});
test("signals and spawn errors are failures", () => {
  for (const result of [
    { status: null, signal: "SIGTERM" },
    { status: null, error: new Error("spawn failed") },
  ]) {
    let count = 0;
    assert.equal(
      runStages(
        () => {
          count++;
          return result;
        },
        () => {},
      ),
      1,
    );
    assert.equal(count, 1);
  }
});
