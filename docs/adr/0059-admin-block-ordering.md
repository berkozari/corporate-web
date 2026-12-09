# ADR 0059 — Admin block ordering

- Status: Accepted
- Scope: CORP-007.7

## Context

Page Builder uses immediate persistence and the existing transactional `PUT /admin/pages/:pageId/blocks/order` endpoint. The endpoint accepts the original order and a permutation of the same IDs, rejecting stale orders with `BLOCK_ORDER_CONFLICT`.

## Decision

Use native HTML drag and drop with a dedicated handle, local drag snapshot, custom drag data type, and a drop target on each row. Moving onto another row moves the source to the target's original index. Provide equally functional Move up and Move down buttons for keyboard and single-pointer operation, including touch devices. Disabled blocks participate in ordering. Use the shared reorder schema at the API boundary. Keep the existing session/page query scope and exclusive mutation lock. Do not optimistically update or automatically retry. Reconcile server data after every mutation including failures. Reject local stale drag snapshots before making an API request. Published pages and pending deletion confirmations do not allow reordering.

## Consequences

No new dependency or migration. Native dragging is intended for desktop browsers; mobile users can use buttons. The server is authoritative and the UI does not claim a move until the request succeeds. This protects order snapshots but does not provide revision-level optimistic locking or real-time collaboration. Configuration forms and preview remain separate tasks.

## Verification

Unit tests cover pure movement plans and the API request contract. Component tests cover buttons, drag and drop, cancellation, stale conflicts and published protection. Browser acceptance is required for native drag behaviour and keyboard focus/navigation.
