# ADR-0113: Contact and Career Verification

## Status

Accepted

## Context

Contact and career introduces public contact submissions, abuse
protection, career openings, private job applications,
administrative management screens, transactional email
delivery and controlled data retention.

The milestone requires independent application tests,
runtime verification and explicit privacy safeguards.

## Decision

- Keep contact and career administration ADMIN-only.
- Require explicit privacy notice acknowledgment.
- Store CV documents in private object storage.
- Prevent quarantined documents from being downloaded.
- Use transactional email outbox processing.
- Maintain independent admin and web test environments.
- Provide structural milestone verification.
- Run offline checks through the existing CI quality gate.
- Keep destructive retention integration tests opt-in.
- Keep production retention disabled by default.

## Verification Commands

### Structural verification

```bash
pnpm verify:contact-career
```

### Regression runner tests

```bash
pnpm contact-career:test:regression
```

### Offline regression

```bash
pnpm contact-career:verify --offline
```

### Local integration regression

```bash
CONTACT_CAREER_INTEGRATION_CONFIRMED=true pnpm contact-career:verify --integration
```

Integration verification must only target an isolated
local development or test environment.

Stop independent API, email worker, scanner and other
data-writing processes before retention verification.

Never run destructive verification against production
databases or production object storage.

## Retention and Privacy

Retention is disabled by default.

Dry-run is the default execution mode when retention
is enabled.

Active submissions and active job applications are
protected by eligibility rules.

HIRED applications require a separate personnel
record retention policy.

Pending, processing and uncertain email deliveries
must be protected from unsafe deletion.

Retention periods are configurable operational values.
They are not a determination of legal compliance.

## Operational Limitations

The current retention implementation is intended for
controlled offline execution.

The following capabilities remain outside the current
production-ready scope:

- Automated online retention scheduling.
- Durable deletion intent and fencing.
- Automatic orphan CV deletion.
- Recovery after successful object deletion followed
  by a failed database commit.
- Verification against versioned object storage.
- Complete erasure across backups and external mailboxes.

Orphan CV detection does not authorize automatic deletion.

Privacy and retention requirements must be approved
before enabling production data deletion.

## CI Integration

Static Validation includes contact and career structural checks
and regression runner unit tests.

Application Tests executes workspace test suites,
including the independent public web form tests.

Production Build verifies application build outputs.

Destructive retention integration tests are not
automatically executed in the shared CI workflow.

The existing CI Quality Gate remains responsible for
evaluating required job results.

## Acceptance Evidence

Record the actual results of the following checks
before merging the milestone:

- Structural verification.
- Offline regression.
- Local integration regression.
- Public web browser acceptance.
- Admin browser acceptance.
- Email and outbox acceptance.
- Workspace quality checks.
- GitHub Actions CI Quality Gate.

## Related Decisions

- ADR-0102: Contact and career foundation.
- ADR-0107: Private job applications.
- ADR-0109: Transactional email outbox.
- ADR-0110: Contact and career UI.
- ADR-0111: Contact and career data retention.
- ADR-0112: Contact and career test isolation.
