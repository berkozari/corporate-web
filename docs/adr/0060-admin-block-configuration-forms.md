# ADR 0060 — Admin block configuration forms

- Status: Accepted
- Scope: CORP-007.8

## Context

The builder has nine versioned block contracts, immediate persistence for structural operations, an existing block PATCH endpoint, and an existing MediaPicker. Until now the configuration panel was a read-only JSON inspection.

## Decision

Use explicit per-block editing with a local typed draft and Save/Cancel controls. Render an exhaustive discriminated-union switch for the nine block kinds. Reuse the full `pageBlockContentSchema` at submit time and `isPageBlockReady` for draft readiness, including nested collections, link validation, media UUIDs and the JSONB byte budget. Do not use raw HTML. Reuse the existing MediaPicker for asset references rather than accepting arbitrary media URLs. List fields have bounded add/remove operations; gallery order follows insertion order. Server-side media availability and publication checks remain authoritative.

Lock other builder operations during the edit session. Keep navigation protection separate from the mutation lock. Send only `{ content }` to the existing update endpoint; retain the draft on failure and reconcile query data without automatic retries. Block submission if a refreshed server snapshot differs from the original content or is no longer a draft. Published pages remain read-only. No optimistic write or automatic publication.

## Consequences

No new dependencies or migration. Incomplete but structurally valid drafts can be saved. Local snapshot comparison is not server-side revision locking: another administrator may change content between a refresh and a save; the endpoint does not take an expected content version. Media preview within each form and collection drag ordering are outside this task. The page preview is a separate task.

## Verification

Form tests exercise all nine types, media selection, invalid links, duplicate gallery assets, incomplete drafts and cancel. Builder integration tests cover explicit content persistence, cancellation, ambiguous failure, refreshed stale content and published protection. Full project checks and real-browser acceptance are required before milestone closure.
