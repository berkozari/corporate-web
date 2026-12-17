# ADR 0108: Localized transactional email delivery foundation

## Decision

- Add Nodemailer 10.6.7 (bundled TypeScript declarations) to the API package; regenerate the workspace lockfile locally.
- Provide four fixed templates in both EN and TR: contact and application acknowledgments, contact and application staff notifications. Text and HTML are generated together. No user-supplied HTML, links, attachments, applicant details, contact messages or CVs are placed in email content.
- Acknowledgment recipients are validated single addresses; staff destinations come only from server configuration. Do not expose arbitrary mail sending endpoints.
- Email is disabled by default. Local Mailpit mode accepts only a loopback SMTP host, is forbidden in production, and does not use SMTP credentials. Production SMTP mode requires either STARTTLS or implicit TLS and verifies the certificate; file and URL access and SMTP debug logging are disabled. TLS to SMTP does not guarantee end-to-end encryption.
- SMTP accepted responses are not proof of final delivery. Stable Message-ID helps correlation, not exactly-once delivery. Delivery errors are sanitized and ambiguous outcomes are not automatically retried by this transport layer.
- Public submission services intentionally do not send email in this task. contact and career will introduce durable transactional outbox records, recipient resolution, dispatch, retry and delivery tracking. The transport accepts an internal notification command, never a public request body.
- Mailpit smoke uses synthetic example.invalid addresses and a unique sender per execution. It checks actual SMTP acceptance, EN/TR content and attachments through the local Mailpit HTTP API. Cleanup is scoped to exact matching fixture IDs. No database mutations, no real SMTP configuration, no global mailbox deletion.

## Configuration

`EMAIL_MODE=disabled` by default; `mailpit` is local only. `smtp` needs `EMAIL_FROM`, `EMAIL_CONTACT_ADMIN_TO`, `EMAIL_CAREER_ADMIN_TO`, `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURITY=starttls|tls`, and optional paired `SMTP_USER`/`SMTP_PASSWORD`. The config is parsed when the email delivery component is explicitly configured, not on API startup in this task. Never commit production credentials. Mailpit's local SMTP and UI port overrides for the smoke command are `MAILPIT_SMTP_PORT` and `MAILPIT_UI_PORT`.

## Limitations

No public form integration or durable delivery yet. No bounce tracking, DKIM/SPF/DMARC provisioning, SMTP abuse controls for acknowledgment delivery, automated malware scanner, or production mail configuration in this task. Before enabling automated acknowledgments, evaluate unverified recipient abuse, opt-in/legal requirements, sending quotas and operational alerts. Mailpit captures test mail; do not relay it externally. Real CVs must not be collected until production scanning and retention controls are implemented.
