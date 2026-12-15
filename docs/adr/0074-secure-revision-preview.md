# ADR-0074: Version-bound draft preview

## Status

Accepted for CORP-009.4.

## Decision

- An authorized pages:update actor issues a random 256-bit bearer capability for one working revision version and one locale. Only SHA-256 digests are stored. TTL is 60–900 seconds; issue returns the secret once. Up to ten active grants per revision; obsolete grants are pruned on issue. Delete explicitly revokes a scoped grant; deletion of the revision cascades.
- Redemption is a POST with the token in its JSON body, never in a URL. Malformed input returns 400; absent, expired, revoked, stale, wrong-language or published grants return 404. Issue and revoke share the page lock. Redemption reads a consistent snapshot. Rate limits use the existing CMS read budget keyed by IP and digest. Tokens are bearer secrets: anyone holding one can redeem until invalidation. Do not log request or response bodies; production requires TLS and protected upstream transport. The API grants no mutation or media-download permissions.
- Preview does not publish, change Page rows, or change revision state. Missing page translation is unavailable; missing enabled block translation is a placeholder, never cross-language fallback. Disabled blocks are omitted. Only requested locale content is returned, not other locale data or reference owner keys.
- A separate Next.js route /{locale}/preview/draft accepts token input and calls a same-origin POST proxy. CMS_API_ORIGIN is required. The preview page is noindex and no-referrer; the JSON responses are private no-store. No token in URL, persistent browser storage or cookies. Rendering is text/structured-content preview, with inert calls to action and image placeholders; it is not pixel-identical to the public renderer. Content already delivered to a browser cannot be recalled; expiry clears the displayed preview on the client, and revocation/version changes prevent new redemption. Global retention cleanup and admin UI are deferred.

## Verification

Run the revision preview unit and isolated HTTP smoke, existing workflow and publication smoke, localization regression, database schema diff, monorepo checks and OpenAPI generation/check. Manually verify the Next.js preview with an issued token, wrong language, expired token, and the live route unchanged. Never paste real preview tokens into public issue trackers or test logs.
