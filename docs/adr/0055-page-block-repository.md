# ADR 0055 — Page block repository and service

Status: Accepted for CORP-007.3.

Use the shared registry to validate input and persisted content at the service boundary. The repository interface separates domain orchestration from Prisma. Reads are scoped to the parent page; list reads use a repeatable-read snapshot. These internal admin reads include disabled blocks and drafts.

All writes acquire the parent page row lock first, recheck DRAFT status, and update the parent actor in the same read-committed transaction. Append checks the 100-block ceiling under this lock. Delete and append compact positions in ascending order (nonnegative distinct positions cannot collide when shifted down in this order). Type and schema version remain immutable during normal update. Content patches replace the entire validated content, not arbitrary JSON paths. A visibility-only patch retains content.

No HTTP routes are exposed in this task. Media references, asset readiness, publication readiness, reorder operations, optimistic concurrency, and public rendering remain deferred. Do not expose media-bearing block writes until reference integration is in place. Direct SQL writers must obey the same page lock and invariants. No migrations or dependencies are introduced.

Verification: block.service.test.ts and db:smoke:page-block-repository (isolated PostgreSQL database, no Redis).
