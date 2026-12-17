# Frontend performance and accessibility

## Rendering and media

The localized Next.js layout resolves current site and legal configuration dynamically. Published CMS, blog and career content must respect publication and consent boundaries; do not introduce cross-request caching that weakens revocation. Preserve public media authorization and cache-control policies. Blog article covers are prioritized, list images are lazy-loaded, and avatar containers reserve their layout space. Do not fabricate intrinsic image dimensions. Fonts use the configured Latin and Latin Extended subsets.

## Accessible interaction

- Provide visible keyboard focus, including beneath sticky headers, and logical landmark and heading order.
- Maintain meaningful accessible names, labels, status messages and error feedback.
- Manage focus when consent controls and submitted forms change state.
- Support responsive layouts, keyboard interaction, zoom and sufficient contrast in both themes.

## Performance review

Use production builds and representative content when evaluating loading, layout stability and interaction responsiveness. Asset disk sizes are not network transfer sizes, and local Lighthouse runs are laboratory measurements rather than field Core Web Vitals. Manual keyboard and assistive-technology review remains necessary; automated checks alone do not establish WCAG compliance.
