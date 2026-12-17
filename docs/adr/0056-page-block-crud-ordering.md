# ADR 0056 — Block CRUD and ordering API

Status: Accepted

Expose nested admin block routes using existing page permissions and shared Redis read/write budgets. Requests and responses share strict Zod contracts; responses contain nested versioned `content`. No anonymous route is introduced.

Reorder requires the complete expected ID sequence and its requested permutation. Compare under the existing parent Page row lock. Stale orders fail with `BLOCK_ORDER_CONFLICT`. Compact positions, shift to a disjoint range, then assign target positions inside one transaction. Page and block lifecycle invariants remain enforced by the repository. A reorder checks the order, not concurrent edits to block content; no revision-level concurrency is implied.

Until block media reference integration integrates media references, reject HTTP create/update content containing non-null media IDs. Internal service calls are not a public API and must not be used to persist unprotected media outside fixtures. Empty draft blocks are supported. Publication readiness is deferred.

Run `pnpm pages:smoke:blocks` using the existing isolated HTTP smoke launcher. No dependencies or database migrations are added. Full builder CI regression will be wired at milestone closure.
