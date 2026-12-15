# ADR-0073: Atomic revision publication

## Status

Accepted

## Decision

An approved working revision can be published only with its current ID and version. The Page row lock serializes publication against other revision and legacy writes. The current normalized legacy snapshot hash must equal the captured source hash; stale source content is never silently overwritten. Validate both locales, all enabled blocks and exact media pins before projecting. Lock old and new media in UUID order. Materialize Page, PageTranslation, PageBlock, PageBlockTranslation and legacy media owner keys in the same transaction as the revision state change and attributed PUBLISH_NOW event. Verify actual projected readiness before committing. Existing RepeatableRead public resolver reads either the old or new committed projection. The projection preserves block UUIDs from the snapshot but recreated rows receive new timestamps. DB uniqueness protects locale slugs and block identity; conflicts roll back the entire transaction. Published revision pins remain protected until page deletion. Imported baselines remain historical and unpinned.

Legacy publish is blocked for pages with any non-baseline revision. Other legacy pages remain backward compatible. Legacy unpublish remains available; it does not mutate history. Legacy draft edits remain available, but source drift blocks workflow publication. Recovery from source drift and revision discard/rebase, rollback, and workflow-aware unpublish/archiving are future work. The latest-published endpoint returns the latest successful non-baseline workflow publication, not proof of current public availability. Page status and the legacy projection determine live visibility; no separate live pointer is added. Old slugs are not redirected. No API/UI migration of all legacy pages is performed yet. Audit history still cascades when a Page is deleted.

## Verification

Run pnpm pages:smoke:revision-publication through the isolated HTTP runner, followed by prior workflow and localization regression. Stop workers during synthetic media tests. Regenerate and check OpenAPI before committing.
