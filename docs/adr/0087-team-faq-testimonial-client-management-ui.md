# ADR 0087 — Team, FAQ, testimonial and client management UI

## Context

Corporate content editor introduced a session-scoped corporate content library, editor and relation picker. Four remaining admin-only modules already have REST and shared Zod contracts (team management and FAQ, testimonial and client management).

## Decision

Extend the existing module configuration, not the API or database. Team member name and testimonial author name are shared, while role/bio and author role/quote are translated. FAQ question/answer and client name/description are translated. Only Team Member and Client have media endpoints; their photoMediaId and logoMediaId are normalized into the existing editor's single-image slot. No media requests or controls for FAQ/Testimonial. Existing cover contracts and labels stay compatible. Per-module sort options and display labels follow API contracts; no slug for these four modules. Testimonial uses the existing nullable client picker and client filter. Client delete is one backend operation; linked Project/Testimonial records cause conflict, not implicit detach. EN, TR and image operations remain separate. No public publication, optimistic versioning, or automatic browser E2E is introduced. Visibility is an editorial flag.

## Verification

Run corporate:test:references-ui and corporate:test:portfolio-ui, full Admin typecheck/lint/test/build, verify:admin, existing corporate API smoke tests and final publishing/localization regression. Manually exercise all four routes, role denial, localized CRUD, photo/logo selection/replacement/removal, client filter/detach, linked client deletion conflict, dirty navigation, and cleanup. Use disposable records only.
