# ADR 0110 — Contact and career UI

Status: Accepted for local development; production intake remains a separate gate.

Three ADMIN-only workspace screens use existing JSON API contracts and session-scoped queries. Sensitive detail, notes and events use zero inactive cache time. Mutations use the backend's current version, explicit reload after a failure and no automatic retry. Jobs are editable in DRAFT only; English/shared and Turkish updates are separate, and unsaved changes block transitions. Application CV downloads require a live administrator session, CLEAN status and a scan timestamp; the API remains authoritative. The client checks the response MIME and bounded length, downloads an attachment via a temporary object URL and revokes it. No public CV URL is created.

Public routes are `/[locale]/contact/form`, `/[locale]/careers/openings` and `/[locale]/careers/openings/[slug]`, avoiding existing single-segment CMS paths. Job lists and details use server-side no-store API requests, locale-specific slugs and canonical/hreflang links. Forms render only when explicitly enabled and given a configured notice version, localized notice text and safe browser API origin. The browser submits directly to the API with credentials omitted, strict shared contracts and no automatic retry. Direct origin avoids trusting client-forwarded IP headers or concentrating writes behind the Next server's IP. This does not solve reverse-proxy client IP handling in production. User-provided text is rendered as text; form values are not persisted in browser storage. The server validates job availability and files independently.

## Local synthetic acceptance configuration

Use synthetic data only. Stop API and web before editing their local (untracked) env files. Keep existing values and add/update the following in `apps/api/.env`:

```dotenv
CONTACT_PRIVACY_NOTICE_VERSION=contact-test-v1
CAREER_PRIVACY_NOTICE_VERSION=career-test-v1
```

Ensure the existing `CORS_ORIGINS` allowlist contains the actual local website origin (`http://localhost:3000` or `http://127.0.0.1:3000`). Keep other origins needed by development; do not use wildcard CORS. Keep email flags disabled unless deliberately testing with Mailpit.

In `apps/web/.env.local` retain existing `CMS_API_ORIGIN` and `SITE_ORIGIN` and add/update:

```dotenv
PUBLIC_SUBMISSIONS_ENABLED=true
PUBLIC_SUBMISSION_API_ORIGIN=http://127.0.0.1:4000
CONTACT_PRIVACY_NOTICE_VERSION=contact-test-v1
CAREER_PRIVACY_NOTICE_VERSION=career-test-v1
CONTACT_PRIVACY_NOTICE_EN="Local test only. Use synthetic data. This is not a production privacy notice."
CONTACT_PRIVACY_NOTICE_TR="Yalnızca yerel test. Sentetik veri kullanın. Bu bir üretim aydınlatma metni değildir."
CAREER_PRIVACY_NOTICE_EN="Local test only. Upload a synthetic PDF, not a real CV."
CAREER_PRIVACY_NOTICE_TR="Yalnızca yerel test. Gerçek CV değil, sentetik PDF yükleyin."
```

Restart API and web. Use an ADMIN test account, create a bilingual job and publish it. Visit both localized contact and career routes. Submit a synthetic contact and PDF application; open their private admin details, change status, add notes, verify event history, check quarantine blocks download, close the job and check public visibility. Test EDITOR/AUTHOR route access. Do not manually set CLEAN in the database. Actual malware scanning remains an independent gate. At the end, set `PUBLIC_SUBMISSIONS_ENABLED=false` and remove test notice versions from API env; restart processes. Never commit local env or real PII. Production legal notices, automated scanning, retention/reconciliation, proxy settings and abuse policy are prerequisites to real intake.
