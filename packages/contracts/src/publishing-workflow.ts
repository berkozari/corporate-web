export const REVISION_STATES = [
  "DRAFT",
  "IN_REVIEW",
  "APPROVED",
  "SCHEDULED",
  "PUBLISHED",
] as const;

export type RevisionState = (typeof REVISION_STATES)[number];

export const REVISION_ACTIONS = [
  "SUBMIT_FOR_REVIEW",
  "APPROVE",
  "REQUEST_CHANGES",
  "WITHDRAW_REVIEW",
  "REOPEN",
  "SCHEDULE",
  "PUBLISH_NOW",
  "CANCEL_SCHEDULE",
  "EXECUTE_SCHEDULE",
] as const;

export type RevisionAction = (typeof REVISION_ACTIONS)[number];

type TransitionMap = Readonly<
  Record<RevisionState, Readonly<Partial<Record<RevisionAction, RevisionState>>>>
>;

const transitions: TransitionMap = {
  DRAFT: {
    SUBMIT_FOR_REVIEW: "IN_REVIEW",
  },
  IN_REVIEW: {
    APPROVE: "APPROVED",
    REQUEST_CHANGES: "DRAFT",
    WITHDRAW_REVIEW: "DRAFT",
  },
  APPROVED: {
    REOPEN: "DRAFT",
    SCHEDULE: "SCHEDULED",
    PUBLISH_NOW: "PUBLISHED",
  },
  SCHEDULED: {
    CANCEL_SCHEDULE: "APPROVED",
    EXECUTE_SCHEDULE: "PUBLISHED",
  },
  PUBLISHED: {},
};

export function getRevisionTransition(
  state: RevisionState,
  action: RevisionAction,
): RevisionState | null {
  return transitions[state][action] ?? null;
}

export function canTransitionRevision(state: RevisionState, action: RevisionAction): boolean {
  return getRevisionTransition(state, action) !== null;
}

export function canEditRevision(state: RevisionState): boolean {
  return state === "DRAFT";
}
