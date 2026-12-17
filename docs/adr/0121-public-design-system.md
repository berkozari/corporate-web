# ADR 0121 — Responsive public shell and design tokens

Status: Proposed; local and browser acceptance pending.

## Context

Navigation and site configuration introduced a locale-aware public configuration API, publication-guarded menus, branding, company information, legal links and cookie preferences. the responsive design foundation and public site shell improve their presentation without changing the public contracts, authorization, storage, or cache strategy.

## Decision

- Retain the current semantic Tailwind/shadcn colors and SSR theme attributes. Brand primary color and computed foreground remain managed by the existing root layout.
- Introduce shared responsive container, spacing, typography, focus and reading-width tokens in a separate public stylesheet. Correct the Inter font variable alias and include Latin Extended for Turkish.
- Use one server-rendered header/footer tree. Small-screen header links stack; groups use native details/summary disclosures, not ARIA menu roles or duplicated mobile links. Linked parents retain their own link and descendants. No JS-driven mobile drawer.
- Preserve all three configured navigation locations, resolver ordering, internal and external link behavior, existing locale switcher (including its route-specific limitations), legal labels and consent component. Keep the consent key based on the policy version.
- Provide a keyboard skip link with a focusable content wrapper (not an additional main landmark). Use a flex shell with a footer at the bottom of short pages.
- Apply the new content primitives first to the home page; remaining route-specific templates are handled in public page presentation and public route presentation. Keep metadata and dynamic no-store behavior unchanged until the SEO/rendering package.

## Validation

Run `pnpm public-web:test:shell`, `pnpm site-public:test:web`, workspace verification, and `SITE_REQUIRE_CONFIGURED=true pnpm site:verify:http` against local API and web. Check keyboard, disclosure, mobile overflow, three themes, brand color, long labels, and EN/TR in real browsers. jsdom tests validate composition and markup, not CSS layout or native disclosure behavior.
