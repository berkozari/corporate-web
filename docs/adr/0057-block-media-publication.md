# ADR 0057 — Block media references and publication readiness

Status: Accepted

Block content uses the existing MediaReference table. A block owns one reference per distinct asset under `page:{pageId}:block:{blockId}`. Content and reference writes share the parent page transaction. Media row locks are acquired in UUID order before reference changes, consistent with the media deletion path. Selected assets must be READY IMAGE records. Disabled blocks retain references. Page deletion locks and removes cover, Open Graph and block references before cascading blocks; assets are not deleted.

Publication now locks the page before checking enabled blocks against shared schema and readiness rules and checking their exact media reference sets. Empty/disabled-only block lists preserve the legacy body publication behavior. A failed readiness check returns PAGE_BLOCK_NOT_READY (409), without changing status. Existing published pages are not rewritten; readiness applies on subsequent publication. Direct database writes bypass application invariants and are not supported as an editing path.

No migration or dependency change. Existing drafts created with media through unsupported direct service/database writes must be repaired by saving their content again before publishing. Public rendering and historical revisions are separate milestones.
