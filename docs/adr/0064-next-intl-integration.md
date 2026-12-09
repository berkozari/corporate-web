# ADR 0064 — Next.js internationalization

## Status

Accepted for CORP-008.3.

## Decision

- Integrate next-intl with the Next.js App Router.
- Consume supported locales and the default locale from
  the shared contracts package.
- Keep static interface messages in locale-specific JSON
  catalogs.
- Keep database-managed CMS translations separate.
- Use a typed message registry and TypeScript module
  augmentation.
- Validate explicitly requested locale identifiers.
- Use the canonical default locale when no explicit
  locale is supplied.
- Provide request-scoped server configuration and a
  client translation provider.
- Use UTC as the initial deterministic formatting time
  zone. User-specific time zones remain deferred.
- Verify message catalog completeness and key parity.

## Routing

This task preserves the existing public routes.

Locale-prefixed routes, locale negotiation, redirects,
navigation helpers and language switching will be
implemented in CORP-008.4.

## Consequences

No database migration or translation API is introduced.

The default public language remains English.

Turkish interface messages are available in the catalog,
but language switching is not enabled in this task.

## Verification

- Shared contracts build.
- Message catalog tests.
- Web typecheck, lint and production build.
- Browser verification of the existing home page.
