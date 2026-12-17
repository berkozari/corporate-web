# ADR 0095 — Blog rich text policy

Status: Accepted

## Decision

Persist a closed subset of Tiptap v3 JSON in the existing JSONB columns. Use the shared `blogDocumentSchema` for create, PATCH and Turkish translation requests. Reject unsupported nodes/marks/attributes rather than silently strip submitted content. Use Tiptap 3.30.0 with the React integration, StarterKit and ProseMirror peer package pinned at the same version. Update the workspace lockfile using pnpm, not by hand.

Allowed blocks: paragraph, heading (2 or 3), blockquote, bulletList, orderedList, listItem, codeBlock, horizontalRule. Inline nodes: text and hardBreak. Marks: bold, italic, strike, underline, code, link. Code excludes other marks. Links accept HTTPS without credentials and root-relative paths (not protocol-relative); reject whitespace, control characters, backslashes and dangerous schemes. Link target, rel, class and title are absent or null; renderer never spreads document attributes. No images, embeds, custom HTML, arbitrary styles or event handlers. Paste is plain text and drop is disabled. The editor emits a discriminated validation result; the future form must block save for invalid changes and remount using a record/locale/reset key. An empty saved document is displayed as an empty paragraph without emitting a write.

Maximum UTF-8 JSON size 200,000 bytes, node depth 12 (top-level block depth 1), 2,000 nodes, 500 children per container. Existing HTTP request depth and size guards remain. The database constraint remains envelope-level; database writers outside the API must not bypass application validation.

Public `BlogRichText` validates the document before rendering. It uses fixed React elements and text children, not HTML injection, arbitrary element names, or attributes from the document. Invalid persisted content returns no output. This component does not establish any public blog route or publication authorization. Publication must separately validate all localized content and media in blog publication. Public routes are public blog and discovery.

## Compatibility

Existing empty documents and ordinary paragraphs remain valid. The earlier broad JSON envelope may contain unsupported drafts. `pnpm blog:audit:documents` is a local-only, read-only, batched audit of EN and TR bodies. Run with editorial processes stopped; if invalid documents exist, back up and explicitly repair them through validated write paths. Never auto-delete or silently rewrite a stored document. The audit does not guarantee that concurrent writers cannot insert invalid data after it runs.

The existing OpenAPI document describes the outer JSON envelope and documents policy bounds; full recursive structural validation happens at runtime. The API surface and database migration history are unchanged.

## Verification

- `pnpm blog:test:rich-text`: shared contract and actual editor/renderer integration tests.
- `pnpm blog:smoke:management`: existing HTTP integration with additional invalid rich-text writes and accepted safe JSON round-trip checks.
- `pnpm blog:audit:documents`: read-only compatibility audit.
- Full typecheck, lint, formatting, OpenAPI, build and prior blog tests.

No new public media delivery, editor route, full blog form, collaborative editing or embedded images in this task.
