# ADR-0118: Legal consent and localized public site configuration contracts

## Status

Accepted for implementation in CORP-013.8–013.9. Runtime integration pending.

## Decision

- Store legal page references and available optional categories in a dedicated managed `site.legalConsent` settings record. Do not expose the underlying settings row through the public API. Protect the key against generic mutations when persistence is implemented.
- Use existing CMS pages by UUID, resolving only current published revisions in the requested locale. No implicit locale fallback. The caller supplies canonical published paths from the publication resolver; this module does not query the database.
- Public navigation is flat and ordered in preorder, with validated parent links. Omit disabled, untranslated and unresolved branches, and groups without visible descendants. Limit depth to three and items to 100. Fixed routes map to existing localized app routes. Validate raw external URLs before parsing on both the management and public path.
- Project only explicitly allowed localized site fields; expose branding availability flags only for independently verified eligible media. No database IDs for branding assets, private settings, storage keys, or signed URLs in this response.
- Consent is opt-in for preferences, analytics and marketing, with necessary always enabled. Missing, invalid, stale, future-dated or expired records default to necessary only. Choose 180 days as an initial product expiry, not a legal determination. Unavailable categories cannot be granted; missing localized privacy or cookie policy disables optional categories.
- The future API generates the opaque `v1-<sha256>` consent policy token from the legal configuration version and current published legal revision identities (including changes to publication availability). A changed token requires a new decision. The server must not trust a client-supplied token when constructing the policy.
- Runtime consent storage, preference UI, actual enforcement before optional scripts, media delivery, API authorization, persistence, and Next.js cache integration are not implemented by this contracts-only package. These must be verified during the integration package. No tracking vendor is introduced.

## Consequences

The public API must resolve current publication and media eligibility consistently, with fail-closed behavior on errors. Cache keys or freshness policy must not allow stale unpublished links or consent policies. Legal text and operational compliance remain separate from this technical design.
