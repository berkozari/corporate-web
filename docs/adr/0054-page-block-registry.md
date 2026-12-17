# ADR-0054: Shared page block registry

## Status

Accepted

## Decision

- `@corporate-web/contracts` exports a nine-type version-1 registry, per-type strict Zod data schemas, a discriminated `PageBlockContent` union and fresh validated defaults. Consumers must validate the complete type/version/data envelope with `pageBlockContentSchema`, not only an individual data schema.
- Draft defaults deliberately permit empty text, empty lists and nullable image/button selections. Publication readiness is a separate future policy; structural validity does not mean an enabled block is ready to publish.
- Rich text uses structured paragraphs and headings, not raw HTML. Render all strings as text; never interpret them as HTML or executable content. Links allow canonical ASCII root-relative paths without queries/fragments and HTTPS URLs without credentials, whitespace or backslashes. No server-side URL fetching is authorized by validation. Media fields use UUIDs only; READY/IMAGE checks and reference management are deferred to block media reference integration.
- Unknown keys, unsupported versions, mismatched data, duplicate gallery UUIDs and overlong lists/text are rejected. UUIDs normalize to lowercase. NUL and unpaired surrogates are rejected for JSONB compatibility. A conservative UTF-8 budget includes extra separator space to stay below the database's 64 KiB textual JSONB constraint. This may reject some payloads that the database could accept. The database remains the final authority.
- The existing PageBlock enum/domain constants and migration remain unchanged. Tests check registry/domain parity. No API routes, database writes, migration, dependencies or UI changes are introduced. Type/version migrations, publication readiness, media integrity, ordering and safe rendering are future tasks.

## Verification

Build shared contracts, then run `pnpm --filter @corporate-web/api exec vitest run tests/unit/page-blocks.test.ts tests/unit/block-domain.test.ts`. The test checks registry parity, defaults, strict validation, URL policy and payload bounds. Run normal workspace quality gates.
