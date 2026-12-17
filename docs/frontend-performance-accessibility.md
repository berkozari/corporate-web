# CORP-016.D — Frontend performance and accessibility

Source review: CORP-016 baseline plus packages A–C. This is a targeted remediation,
not a WCAG conformance certificate or a measured performance improvement.

## Findings and changes

| Finding                                                       | Change                                                                                            | Verification                                         |
| ------------------------------------------------------------- | ------------------------------------------------------------------------------------------------- | ---------------------------------------------------- |
| A11Y-001: cookie controls are replaced during interaction     | Focus heading on explicit open; restore trigger on successful save/cancel; no initial focus theft | Cookie integration tests and keyboard walkthrough    |
| A11Y-002: submitted form removes or disables focused controls | Focus success or blocked-state message; expose busy state                                         | Submission integration tests and browser walkthrough |
| A11Y-003: sticky Admin header can obscure focus               | Root scroll padding and visible focus outline                                                     | Browser keyboard and zoom checks                     |
| A11Y-004: small cookie controls                               | Minimum button and label heights                                                                  | Browser target-size checks                           |
| PERF-003: article cover is lazy like list thumbnails          | Eager/high-priority article cover; keep lists lazy                                                | Image regression and Lighthouse comparison           |
| PERF-004: avatar lacks explicit dimensions                    | Reserve 40 x 40 layout box                                                                        | Image regression                                     |

## Rendering, media and fonts

- The locale layout explicitly uses `force-dynamic` to obtain current site and legal data.
  Do not change this to static rendering without publication and consent consistency tests.
- Inter Latin/Latin Extended and non-preloaded Geist Mono are already configured.
  Preserve current font strategy pending measured evidence.
- Existing public media routes resolve published content. Keep direct media delivery and
  existing cache-control policies; do not enable Next image optimizer caching for these URLs.
- Cover and CMS image intrinsic dimensions are not exposed by the current public contracts.
  Do not fabricate dimensions or force a crop. Assess layout shift on pages with real media;
  a future contract may expose verified dimensions. The 40 x 40 avatar is an intentional fixed box.
- Build asset inventory reports raw disk bytes for `.next/static` and Admin `dist`, not
  compressed network bytes or per-route bundles. Use the existing Lighthouse report
  inspector for actual per-page laboratory measurements.

## Verification

Run `pnpm verify:corp-016:d` and the full workspace quality checks. After production builds,
run `pnpm frontend:inspect:build`. Keep measurements with the same browser, route, data,
viewport, theme and build configuration when comparing.

Manual WCAG 2.2 AA sampling: EN/TR home, CMS with media, blog list/detail, contact,
career application, consent controls, Admin login/dashboard and a table/editor/dialog.
Check keyboard-only navigation, skip links, focus order/visibility, focus not obscured,
contrast (4.5:1 normal text, 3:1 large text; applicable non-text contrast), accessible names,
status/errors, 200% text zoom and 320 CSS px reflow, and target size (24 CSS px or applicable
exception). Include a screen reader and both themes. Record failures and not-tested items;
Lighthouse alone cannot establish conformance. Reference: https://www.w3.org/TR/WCAG22/.

## Limitations

No measured performance gains are claimed until local reports exist. The high-priority
cover may compete with other resources on some layouts; review actual LCP. Root scroll
padding does not guarantee focus visibility in nested scroll containers and dialogs.
No database, API contract, dependency, rendering mode or retention changes are included.
