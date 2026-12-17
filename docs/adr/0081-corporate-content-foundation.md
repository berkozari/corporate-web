# ADR 0081 — Corporate content foundation

Status: Accepted, runtime validation pending.

## Decision

Create seven independent relational editorial models and seven translation tables: Service, Client, Project, CaseStudy, TeamMember, Faq and Testimonial. English is authoritative in each base table; Turkish is the only translation locale. Team member name and testimonial author name are invariant. Client name can be localized. Service, Project and CaseStudy have slugs unique per module in English and per module/locale in translations. Routing and reserved slugs will be decided before public exposure. A CaseStudy requires exactly one Project; a Project has at most one CaseStudy. Project and Testimonial can optionally reference a Client. Referenced projects/clients cannot be deleted until references are removed. Translation rows cascade on owner deletion.

Position is nonnegative, ties are permitted and future queries must order by position then id. Visibility and featured flags default to false and are editorial preferences, NOT publication state. The new tables are editable draft data only; no public read API or publication status is introduced. Existing PageRevision, Page publication projections and outbox are not changed. Before public reads are implemented, corporate publication must define immutable published projections, publication validation, concurrency and reference/media pinning. Do not render these editable rows directly in public blocks. This avoids claiming a shared revision model before its lifecycle and dependencies are designed.

Media assignment is intentionally deferred to the API tasks: use existing MediaReference owner keys with transactional READY/type validation and deletion locks. No direct media ID column that bypasses reference protection is introduced. Future owner keys must use a stable corporate module and UUID namespace and be documented before writing references. No new routes, RBAC, migration of existing content, or dependencies are part of this task. The contract inputs are strict Zod schemas; cross-record uniqueness and FK checks remain the database's responsibility. Audit actor tracking, authorization, update concurrency and API error mapping are deferred to API tasks.

## Verification

Run `pnpm db:smoke:corporate-content-models` before deploying the migration: it replays migrations in a random isolated PostgreSQL schema, uses only synthetic records and removes that schema. Then run `pnpm db:validate`, `pnpm db:migrate:deploy` after reviewing migration status and backing up local data, `pnpm db:generate`, `pnpm db:migrate:diff`, `pnpm corporate:test:contracts`, and existing publishing/localization/monorepo regressions. No reset or Redis flush. CI integration is planned for corporate content closure. Database checks do not establish API security or publication behavior.
