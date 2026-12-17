# ADR-0051 — Admin page listing and publication controls

Reuse authenticated requests, session-scoped query keys and the existing ADMIN route guard. Render page body as text in an explicit detail dialog. List only summaries with server pagination and filtering. Publish, unpublish and delete require explicit confirmation; never automatically retry mutations. Refresh session-scoped page queries after success or an ambiguous failure. The backend remains the authority for permission and lifecycle validation.

The Pages navigation inherits the existing ADMIN-only Settings guard temporarily. Separate frontend permissions when roles diverge. Create/edit forms and media/SEO editing are deferred to the page editor; public routing is not enabled here.
