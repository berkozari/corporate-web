# ADR 0099 — Ranked Content Search API

Status: Accepted; runtime acceptance pending.

## Decisions

- `GET /api/v1/public/search?locale=en&query=architecture&kind=ALL&page=1&limit=10` is unauthenticated, no-store, with an independent Redis budget of 60 requests/IP/15 minutes. Queries are not written to application request logs by the existing logger.
- New SQL function `corp_ranked_search_candidates` preserves the six expression GIN indexes and the original discovery function. Fixed locale-specific `plainto_tsquery` and `ts_rank_cd(..., 32)`; pages use the maximum title/body or individual enabled-block score, not the sum. `UNION ALL` then group by document identity. Sort score DESC, kind ASC, UUID ASC. Ranking is a relative relevance heuristic, not a confidence probability.
- Filters are applied before candidate limiting. Category and tag are UUID filters against published snapshot taxonomy IDs, combined with AND; they restrict ALL to blogs. PAGE with taxonomy filters is invalid. No mutable taxonomy joins.
- Validate candidates in 25-row batches using existing public-page guard and snapshot hash under Repeatable Read. Slice only validated results. Fetch up to 1001 SQL candidates; scan at most 1000. Return 503 SEARCH_SCAN_LIMIT if the scan budget prevents determining the requested page. No misleading total count. `hasNext` reflects accessible pages only; maximum page 20 and limit 20. Changes across requests can shift offset pagination; order is deterministic for unchanged content. SQL ranking still processes matching rows before limit; plan/load evaluation is blog regression checks.
- Snippets are plain text from validated visible fields, max 240 Unicode code points plus ellipses. Prefer literal matching fragments; otherwise fallback to first nonblank text. No HTML/highlight markup, raw attributes or arbitrary URL values. Consumers must render as text. No stemming-aware snippet highlighting yet.
- No public blog detail/list page or frontend search UI in this task; result links will be connected in public blog and discovery. No cache, autocomplete, fuzzy search, exact total or cross-block term aggregation. No dependency changes. Migration only adds one SQL function.

## Verification

Run isolated migration replay, contracts, snippet tests, ranked HTTP smoke and previous discovery/publication regression. Production plan/load tests remain for milestone closure.
