# ADR 0085 — FAQ, testimonial and client management APIs

## Status

Accepted for CORP-010.5.

## Decision

Use existing Faq, Testimonial and Client models. Add 29 ADMIN-only routes under `/api/v1/admin/faqs`, `/api/v1/admin/testimonials` and `/api/v1/admin/clients`. Use existing default-deny permissions, dedicated read/write rate limits, strict contracts, repeatable-read pagination and deterministic ordering. FAQ question/answer, testimonial quote/author role and client name/description are translated into Turkish. Author name is shared; no unique labels or new migration. List responses omit answer, quote or description respectively. Search covers FAQ question, testimonial author name and role, client name, including relevant Turkish fields. PATCH preserves omitted values. Testimonial clientId is nullable, with database FK conflict mapped to 409; filter by clientId. Client deletion is restricted by projects and testimonials. A failed deletion rolls back its media detach. Client logo uses `corporate:client:<id>:logo`, `logoMediaId` UUID v4 or null and existing READY IMAGE reference rules. FAQ and testimonial have no media endpoints. Deletion never deletes media assets. No optimistic version field or public routes; visibility remains editorial only until CORP-010.9.

## Verification

Run `pnpm corporate:test:references` and the three `corporate:smoke:faqs`, `corporate:smoke:testimonials`, `corporate:smoke:clients` commands. Regenerate OpenAPI and run preceding corporate content and publishing regressions. Stop application and worker processes before local smoke tests. No DB reset or Redis flush.
