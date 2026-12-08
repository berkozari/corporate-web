# ADR-0035: Media asset foundation

## Status

Accepted

## Decision

PostgreSQL stores media metadata; object storage contains binary data.
The API allocates UUID v4 identities and derives separate staging and original keys.
Original objects must never be writable using upload credentials. Promotion must validate the exact bytes promoted, not just an earlier HEAD response.
Expected upload metadata is distinct from verified metadata. Byte counts use BigInt; future API contracts must serialize them explicitly (decimal strings or bounded safe integers).
Uploader deletion sets the relation to null without deleting media. Uploader is attribution, not authorization.
Only READY assets may be served; no public URLs or upload credentials are stored. The original filename is display metadata, not a path.

Lifecycle: PENDING_UPLOAD -> UPLOADED -> PROCESSING -> READY. Pending, uploaded and processing assets can fail; all nonterminal assets except DELETING can enter DELETING. DELETED is terminal and follows confirmed storage cleanup. Repeated jobs must be handled idempotently by future services; state transitions require atomic conditional updates. Failed uploads require a new asset identity rather than reuse of an old upload URL.

The migration enforces key, size, checksum, dimension, READY and deleted timestamp invariants. Prisma does not express these CHECK constraints in its schema; preserve them in future migrations. The database does not enforce the full transition graph; the domain helper is not itself an atomic write.

## Deferred

Storage configuration, presigning, upload limits and MIME allowlists, authorization, verified object promotion, variant model, processing jobs, metadata endpoints and reference-aware deletion are subsequent tasks. SVG and executable content are not implicitly allowed by the media kind enum. No storage objects are created by this task.

## Verification

Unit tests exercise the full lifecycle matrix and key generation. The database smoke script deploys the migration chain in a disposable local PostgreSQL database, tests constraints and removes the database.
