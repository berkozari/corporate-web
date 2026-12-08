# ADR-0034: Admin Foundation Verification

## Status

Accepted

## Decision

- Include all admin TypeScript source and test files in lint checks.
- Apply React Hooks rules to application source and Vite Fast Refresh rules to TSX source.
- Keep generated UI export exceptions limited to the existing variants.
- Verify effective ESLint configuration for every TypeScript source and test file.
- Exercise dashboard and settings components with isolated transport fixtures.
- Exercise provider startup and protected request recovery with controlled fixtures.
- Reuse workspace tests and the existing CI quality gate.

## Boundaries

Component tests do not verify real browser cookie or Web Locks behavior.
Local browser verification remains necessary for cross-tab refresh, logout,
account changes, and real API CRUD. Frontend route guards are not a replacement
for backend authorization. A transport failure may leave a server mutation
outcome uncertain; no automatic mutation replay is enabled.

Production deployment requires same-origin routing and supported browser
coordination. Production hardening and automated browser E2E are later milestones.
