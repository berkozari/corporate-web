# ADR-0006: Continuous Integration Strategy

## Status

Accepted

## Context

The corporate-web monorepo contains multiple
applications, shared packages and infrastructure
services.

Local development validation alone cannot guarantee
that changes will build and execute consistently
in a clean environment.

An automated integration pipeline is required before
changes are merged into the main branch.

## Decision

Use GitHub Actions for continuous integration.

Maintain the primary workflow in:

    .github/workflows/ci.yml

Use a reusable composite action for workspace setup:

    .github/actions/setup-workspace/action.yml

## Workflow Triggers

Run continuous integration for:

- Pushes to main.
- Pushes to feature branches.
- Pull requests targeting main.
- Manual workflow dispatch.

## CI Jobs

### Static Validation

Validate:

- Prettier formatting.
- TypeScript compilation.
- ESLint rules.
- Git whitespace integrity.

### Application Tests

Execute automated tests across the workspace.

The foundation test suite covers the API,
background worker and shared contracts.

### Production Build

Build all applicable workspace applications
and shared packages.

Verify expected build entry points and upload
build artifacts for inspection.

### Runtime Smoke

Start infrastructure services using Docker Compose.

Validate:

- PostgreSQL connectivity.
- Redis connectivity and configuration.
- Object storage availability.
- Mailpit availability.
- Compiled API startup.
- HTTP smoke tests.
- Real BullMQ job execution.
- Application graceful shutdown.

Collect diagnostic logs and stop infrastructure
services when the job finishes.

### CI Quality Gate

Aggregate the results of the validation jobs.

Fail the quality gate if any required validation
job does not succeed.

## Dependency Management

- Use Node.js 24.
- Use the pnpm version declared in package.json.
- Cache the pnpm store.
- Install dependencies using the committed lockfile.
- Enforce frozen lockfile installation.
- Disable Husky installation in CI.

## Security

- Use read-only repository permissions.
- Disable persisted checkout credentials.
- Avoid production credentials in CI.
- Apply job timeouts.
- Configure workflow concurrency.
- Exclude sensitive configuration files from
  uploaded build artifacts.

## Artifact Management

Retain build artifacts and runtime diagnostics
for seven days.

Build artifacts are intended for validation and
inspection.

They are not independently deployable production
release packages.

## Branch Strategy

Use milestone-based feature branches.

Require successful CI validation before merging
a milestone into main.

Configure branch protection after the required
CI status checks become available.

## Alternatives Considered

### Local Validation Only

Does not provide independent verification in a
clean execution environment.

### Single Sequential CI Job

Simplifies workflow configuration but reduces
parallel execution and makes failure isolation
more difficult.

## Consequences

### Positive

- Automated and reproducible validation.
- Earlier detection of integration failures.
- Improved visibility into build and test results.
- Consistent milestone quality gates.
- Runtime verification in a clean environment.

### Negative

- Additional CI execution time.
- Dependency on GitHub-hosted runners.
- Dependency on upstream container registries.
- Workflow maintenance requirements.

## Validation Status

Local validation is performed during the foundation
milestone.

Remote GitHub Actions execution must be verified
before the milestone is merged into main.

## Future Considerations

Immutable action pinning, dependency scanning,
artifact integrity verification, production packaging
and continuous deployment will be addressed during
later security and deployment milestones.
