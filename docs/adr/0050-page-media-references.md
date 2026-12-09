# ADR-0050: Page media references

Use two canonical MediaReference owner keys per page (`page:<uuid>:cover`, `page:<uuid>:og`). No duplicate Page columns. Index owner key; application writers must use the page row lock and helpers. Existing composite unique constraint prevents duplicate asset/key pairs; read fails closed if multiple assets share one slot. The generic reference table has no page foreign key; all Page deletion must go through PrismaPageRepository.deleteDraft. Direct SQL writes are outside this guarantee.

Read with RepeatableRead; write with ReadCommitted, page row lock then all affected asset row locks ordered by UUID. Validate READY IMAGE before mutation and use existing attach/detach helpers; update actor and timestamp in the same transaction. Publish and delete serialize on the Page row. Media deletion serializes on asset rows and checks references. No storage mutations on page deletion.

GET/PATCH /admin/pages/:id/media use existing pages:read/update and limits. Separate contract keeps existing CRUD responses compatible. The controlled PageMediaFields component and API client are ready for later page forms; selection alone is not persistence. Public rendering is deferred.

Smoke fixtures are database-only; stop workers before running. No Redis calls, no storage objects. HTTP integration and browser form verification remain milestone closure work. No claim of database-level one-slot uniqueness against unauthorized direct SQL writers.
