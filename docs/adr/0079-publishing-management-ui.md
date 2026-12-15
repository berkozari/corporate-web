# ADR 0079: Publishing workspace and cache policy

Accepted for CORP-009.9.

- Keep the current public read projection and uncached public fetches; no Redis content cache, Next.js tag cache or revalidation webhook is introduced. Verify existing public API and web cache policy and test publish/unpublish via the existing regression suite and browser. This avoids a second consistency protocol for a cache that does not exist.
- Open an explicit publishing workspace from a saved, clean page editor. Keep legacy editor compatibility for existing pages. For managed pages, use the revision workspace exclusively; the existing backend guards remain authoritative. Legacy writes can cause source drift; the workspace does not bypass that conflict.
- Edit EN/TR page fields and page media using isolated local state; edit block arrays as structured JSON with defaults for all supported types. Derive media references and positions before saving; the server still validates all content, media and ownership. Block-level visual form integration is not part of this initial management UI.
- Use scoped TanStack Query keys, strict shared response/request schemas, server-side permissions and the current revision version. After mutation, mark page queries stale and reload working revision, latest publication, history and execution state. No automatic mutation retry. Refresh on uncertain responses and when a scheduled job may have run. Do not overwrite an unsaved draft with background polling.
- Preview credentials stay in component memory only; the user copies the token into the existing public preview form. Do not put tokens in URLs or query cache. Closing/refreshing does not revoke a token; explicit revoke or expiry/version checks apply.
- History restoration requires a new editorial approval. Archive and unpublish retain history; notes and confirmations are required. Manual schedule retry creates a new generation as before.
- This is an incremental UI, not a full visual revision page builder. Manual browser acceptance covers state gating, stale version, token, scheduled execution and public cache freshness.
