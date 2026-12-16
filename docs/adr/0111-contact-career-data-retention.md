# ADR 0111: Contact and career offline retention foundation

Retention is disabled by default. Local maintenance only; no production deletion or automatic worker registration. Enable explicitly, run a read-only report first, and stop API, workers, scanners and other writers before applying. The CLI cannot prove that external processes are stopped. Never apply against real applicant data without approved retention policy, legal-hold review and backup/restore procedures. Example defaults are not legal requirements.

Eligibility uses parent updatedAt and recent notes/events/outbox metadata. Contact RESOLVED/SPAM/ARCHIVED and application REJECTED/WITHDRAWN only. HIRED and active applications are protected. Only SENT/CANCELLED outbox rows are eligible; FAILED, PENDING, PROCESSING and UNCERTAIN block deletion. CV metadata age must also satisfy its own retention window. Application and CV are removed together; CV-only expiration is not implemented.

A run selects at most 25 owners per type. Each deletion transaction locks relevant tables, rechecks eligibility and cascades notes/events/outbox. CV storage delete precedes metadata/parent deletion; a failed object delete retains metadata, while failed DB commit after object deletion can leave missing bytes. Retry only while offline; investigate failures before restarting services. No cross-system atomicity guarantee. Versioned/suspended buckets are refused for apply. External mail, logs, snapshots, replicas and backups need independent retention controls.

Orphan discovery is report-only: canonical career prefix, grace interval, DB reference check, bounded pagination. Upload-before-commit makes age insufficient proof of safe deletion. Never automatically delete listed orphans. The count is advisory and can change. No keys, IDs, email addresses or raw errors in CLI reports.

Production automation requires a durable deletion intent/fencing protocol spanning upload, scanning, admin updates and email delivery; legal holds; production storage version lifecycle; and isolated integration/failure recovery tests. Current maintenance is a foundation, not production readiness.
