# ADR-0049: Page SEO metadata

## Status

Accepted

## Decision

- Use the existing nullable `seoTitle` and `seoDescription` columns (255/500 characters). `PATCH /admin/pages/:id/seo` accepts only these fields, rejects an empty patch, trims strings, rejects blank strings and control characters within normalized values, and accepts explicit null to clear a field.
- Reuse `pages:update` and existing write rate limits. Only DRAFT rows may be updated; the authenticated actor and metadata are updated atomically with a status predicate. No change to publication or ordinary CRUD contracts.
- The internal published-only SEO lookup resolves explicit metadata first, then the page title and a whitespace-normalized excerpt of at most 160 UTF-16 code units, without splitting a surrogate pair. Empty description falls back to null. Explicit metadata is not truncated to editorial targets. Fallbacks are not persisted.
- Values are plain text, not HTML. The public renderer must escape them. Site-wide defaults, Open Graph media, canonical URLs, public HTTP routing, cache invalidation and SEO rendering are deferred. The published page projection remains unchanged for compatibility.
- Title/description display length guidance is editorial, not a search engine guarantee.
