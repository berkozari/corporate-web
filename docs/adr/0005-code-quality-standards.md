# ADR-0005: Code Quality Standards

## Status

Accepted

## Context

The corporate-web monorepo contains multiple
applications and shared packages with different
runtime and framework requirements.

Without centralized engineering standards, code
formatting, dependency versions, TypeScript
configuration and commit conventions can become
inconsistent across the workspace.

## Decision

Establish shared code quality standards across the
monorepo using TypeScript, ESLint, Prettier, Husky,
lint-staged and Commitlint.

## Runtime and Dependency Management

- Use Node.js 24.
- Use pnpm 10.
- Maintain a single workspace lockfile.
- Install dependencies using frozen lockfile
  enforcement in CI.
- Use pnpm catalogs for shared dependency versions.
- Maintain explicit framework-specific dependency
  versions where compatibility requires them.

## TypeScript

Maintain shared TypeScript configurations in
packages/typescript-config.

Provide separate configurations for:

- Base TypeScript settings.
- Node.js applications.
- React applications.
- Next.js applications.

Use strict TypeScript settings and explicit type
boundaries.

Use native ESM and NodeNext module resolution for
backend applications.

Framework-specific compiler exceptions must remain
scoped to the affected application or configuration.

## ESLint

Maintain reusable backend ESLint configurations in
packages/eslint-config.

Use framework-specific ESLint configurations for
the Next.js and React applications.

Enforce:

- TypeScript recommended rules.
- Explicit type imports.
- Unused variable detection.
- React framework rules where applicable.
- Consistent code quality across workspace packages.

Disable ESLint formatting rules that conflict
with Prettier.

## Prettier

Maintain a shared root Prettier configuration.

Use application-specific Prettier configuration
for Tailwind CSS class sorting in the frontend
applications.

Exclude dependencies, generated files, build
outputs and runtime artifacts from formatting.

## Git Hooks

Use Husky to manage Git hooks.

### Pre-commit

Run lint-staged to validate and format staged files.

### Commit-msg

Validate commit messages using Commitlint.

### Pre-push

Run workspace formatting, TypeScript validation,
ESLint and automated tests.

## Commit Convention

Follow the Conventional Commits specification.

Require a commit scope and enforce a maximum
header length of 100 characters.

Use milestone identifiers as commit scopes where
appropriate.

Example:

    feat(corp-001): establish project foundation

## Quality Gates

Provide root workspace commands for:

- Formatting.
- Formatting verification.
- TypeScript validation.
- ESLint validation.
- Unit and integration testing.
- Production builds.
- Combined workspace verification.

## Alternatives Considered

### Independent Application Configurations

Provides application-level flexibility but increases
duplication and configuration drift.

### Manual Code Review Only

Does not provide consistent automated enforcement
and increases review overhead.

## Consequences

### Positive

- Consistent engineering standards.
- Reduced configuration duplication.
- Earlier detection of code quality issues.
- Predictable commit history.
- Reproducible automated validation.

### Negative

- Additional development dependencies.
- Increased commit and push validation time.
- Framework compatibility may require scoped
  configuration exceptions.

## Future Considerations

Review dependency security scanning, automated
dependency updates, coverage thresholds and
additional static analysis during later milestones.
