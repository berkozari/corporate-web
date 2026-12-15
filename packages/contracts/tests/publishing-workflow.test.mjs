import assert from "node:assert/strict";
import { test } from "node:test";

import {
  REVISION_STATES,
  REVISION_ACTIONS,
  getRevisionTransition,
  canTransitionRevision,
  canEditRevision,
} from "../src/publishing-workflow.ts";

const expected = new Map([
  ["DRAFT:SUBMIT_FOR_REVIEW", "IN_REVIEW"],
  ["IN_REVIEW:APPROVE", "APPROVED"],
  ["IN_REVIEW:REQUEST_CHANGES", "DRAFT"],
  ["IN_REVIEW:WITHDRAW_REVIEW", "DRAFT"],
  ["APPROVED:REOPEN", "DRAFT"],
  ["APPROVED:SCHEDULE", "SCHEDULED"],
  ["APPROVED:PUBLISH_NOW", "PUBLISHED"],
  ["SCHEDULED:CANCEL_SCHEDULE", "APPROVED"],
  ["SCHEDULED:EXECUTE_SCHEDULE", "PUBLISHED"],
]);

test("revision state and action inventory", () => {
  assert.equal(REVISION_STATES.length, 5);
  assert.equal(REVISION_ACTIONS.length, 9);
  assert.equal(new Set(REVISION_STATES).size, 5);
  assert.equal(new Set(REVISION_ACTIONS).size, 9);
});

for (const state of REVISION_STATES) {
  for (const action of REVISION_ACTIONS) {
    const target = expected.get(`${state}:${action}`) ?? null;

    test(`${state} / ${action}`, () => {
      assert.equal(getRevisionTransition(state, action), target);

      assert.equal(canTransitionRevision(state, action), target !== null);
    });
  }
}

for (const state of REVISION_STATES) {
  test(`editing policy: ${state}`, () => {
    assert.equal(canEditRevision(state), state === "DRAFT");
  });
}

test("immediate publication lifecycle", () => {
  let state = "DRAFT";

  for (const action of ["SUBMIT_FOR_REVIEW", "APPROVE", "PUBLISH_NOW"]) {
    state = getRevisionTransition(state, action);
    assert.notEqual(state, null);
  }

  assert.equal(state, "PUBLISHED");
});

test("scheduled publication lifecycle", () => {
  let state = "DRAFT";

  for (const action of ["SUBMIT_FOR_REVIEW", "APPROVE", "SCHEDULE", "EXECUTE_SCHEDULE"]) {
    state = getRevisionTransition(state, action);
    assert.notEqual(state, null);
  }

  assert.equal(state, "PUBLISHED");
});

test("review rejection requires a new approval", () => {
  const state = getRevisionTransition("IN_REVIEW", "REQUEST_CHANGES");

  assert.equal(state, "DRAFT");
  assert.equal(canEditRevision(state), true);
  assert.equal(canTransitionRevision(state, "PUBLISH_NOW"), false);
});

test("published revisions have no outgoing transitions", () => {
  for (const action of REVISION_ACTIONS) {
    assert.equal(getRevisionTransition("PUBLISHED", action), null);
  }

  assert.equal(canEditRevision("PUBLISHED"), false);
});
