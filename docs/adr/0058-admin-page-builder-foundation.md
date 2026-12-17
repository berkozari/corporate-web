# ADR 0058 — Admin Page Builder foundation

## Decision

Open a dedicated builder view from a saved, clean page editor. Existing page form and publication controls remain separate. A newly created draft must first be saved; leaving the builder returns to the page list so that the next editor session loads fresh page data.

Use shared registry labels, defaults and validation for block requests. The server remains authoritative for permissions, publication status, positions, media validity and the block limit. Configuration is read-only until block configuration forms; reordering follows in block ordering.

Block list and page status are read together in a session-scoped TanStack Query. Write requests are serialized within the mounted builder, are never automatically retried, and invalidate page queries and refetch the current builder after either success or failure. An uncertain create is not automatically repeated. Cached data from a different authentication scope must never be rendered. Busy state is forwarded to the existing page editor navigation guard.

## Consequences

Block changes are persisted immediately and are not part of the general page form's staged save. Client readiness hints validate content structure only, not database or media state. A fresh server read is required before enabling writes after an error. Server-side transaction and authorization rules remain necessary in concurrent editing sessions.
