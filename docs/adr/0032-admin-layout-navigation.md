# ADR-0032: Admin Layout and Navigation

## Status

Accepted

## Decision

- Reuse the existing authenticated admin layout.
- Centralize navigation metadata.
- Filter navigation using existing permission definitions.
- Display only implemented application routes.
- Keep active navigation synchronized with React Router.
- Derive breadcrumb labels from navigation configuration.
- Use responsive desktop and mobile navigation.
- Use accessible Radix primitives for account and mobile menus.
- Display user details from the authentication store.
- Delegate logout to the existing session coordinator.
- Keep backend authorization authoritative.

## Security

Hidden navigation links do not constitute authorization.
Protected routes and backend RBAC remain mandatory.

Authentication credentials must not be rendered in the layout.

## Verification

Use unit tests for navigation filtering and integration
tests for active routes, role changes, mobile navigation,
account controls and logout error handling.
