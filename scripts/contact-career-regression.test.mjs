import assert from "node:assert/strict";
import test from "node:test";

import { buildPlan, runRegression } from "./contact-career-regression.mjs";

test("defaults to offline verification", () => {
  assert.deepEqual(buildPlan(), buildPlan(["--offline"]));
});

test("offline plan excludes storage deletion smoke tests", () => {
  const plan = buildPlan();

  assert.ok(!plan.includes("career:smoke:retention"));

  assert.ok(!plan.includes("contact-career:smoke:retention"));
});

test("integration includes all offline checks", () => {
  const offline = buildPlan();
  const integration = buildPlan(["--integration"]);

  assert.deepEqual(integration.slice(0, offline.length), offline);
});

test("integration includes retention smoke tests", () => {
  const plan = buildPlan(["--integration"]);

  assert.ok(plan.includes("contact-career:smoke:retention"));

  assert.ok(plan.includes("career:smoke:retention"));
});

test("rejects invalid or conflicting flags", () => {
  assert.throws(() => buildPlan(["--force"]));

  assert.throws(() => buildPlan(["--offline", "--integration"]));
});

test("stops immediately after a failed command", () => {
  const calls = [];

  const result = runRegression([], (command, args) => {
    calls.push([command, ...args]);

    return {
      status: calls.length === 2 ? 1 : 0,
    };
  });

  assert.equal(result.success, false);
  assert.equal(result.completed, 1);
  assert.equal(calls.length, 2);
});

test("reports process spawn failure", () => {
  const result = runRegression([], () => ({
    status: null,
    error: new Error("Synthetic spawn failure"),
  }));

  assert.equal(result.success, false);
  assert.equal(result.completed, 0);
});

test("executes all checks in order", () => {
  const calls = [];

  const result = runRegression(["--offline"], (command, args) => {
    calls.push([command, ...args]);

    return { status: 0 };
  });

  assert.equal(result.success, true);

  assert.equal(result.completed, buildPlan().length + 1);

  assert.deepEqual(calls.at(-1), ["git", "diff", "--check"]);
});
