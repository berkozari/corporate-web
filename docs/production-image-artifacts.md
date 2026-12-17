# Production container image validation and artifacts

The fixture-only production container build job participates in the CI
quality gate. It does not start the production stack, deploy, use production
credentials or publish images to a registry.

## Local validation

From the repository root, with a local Docker context:

```sh
pnpm verify:image-artifacts
pnpm production:artifacts:build
pnpm production:artifacts:verify
```

The build command first validates and builds the production Compose fixture from
the production configuration. Docker can reuse its existing build cache. It inspects the eight
service image tags in `corporate-web-production-buildcheck`, including the
three API-based services, then runs network-disabled entrypoint probes using the
inspected image IDs. Seven application/operations service tags must specify the
expected non-root user. The edge proxy is the explicit exception; its inherited
root master process and Nginx worker model remain unchanged. The API target also
has native Argon2 and Sharp build probes in the Dockerfile.

The manifest records the source HEAD and working-tree dirty flag, image ID,
reference, Linux architecture, configured user and size in bytes. The image IDs
are local config digests, not registry manifest digests. Sizes are individual
image sizes and must not be summed as unique disk usage. The CI job requires a
clean checkout at `GITHUB_SHA`; local uncommitted builds are marked dirty. The
metadata is not a signed provenance attestation.

Output: `.ci-logs/production-images/manifest.json` and `SHA256SUMS`. The verifier
checks the exact image set, user and platform policy, commit (in CI), and SHA-256
of the manifest. Only these small files are uploaded to GitHub Actions. The
existing workspace build artifact is unchanged. The CI check does not verify a
download from GitHub or perform an image vulnerability scan.

## Optional portable local archive

```sh
pnpm production:artifacts:archive
pnpm production:artifacts:verify-archive
```

This repeats the cached fixture build and probes, then uses `docker image save`
to create a single tar containing the eight image tags. The output directory is
`.ci-logs/production-image-archive/`, containing `manifest.json`, `SHA256SUMS`
and `images.tar`. The verifier streams the tar through SHA-256 and checks its
length without loading or running it. This may use substantial disk space. Do
not run simultaneous artifact builds against the same project tags/output path.

The archive is architecture-specific and includes the migration image with
source and development tooling. Do not publish it publicly without reviewing
its contents. Keep credentials outside the tracked source and build context.
The archive is not a database backup. SHA-256 detects corruption but does not
authenticate the producer; a trusted checksum or signature is needed for that.
No registry digest, SBOM, vulnerability scan, image-load test or release signing
is claimed here. Full TLS proxy and service readiness/rollback verification
requires a separately provisioned host and operational acceptance.

## CI

`Production Container Images` is a required job of `CI Quality Gate`.
The job runs on Ubuntu with Node 24, builds with synthetic environment values,
checks the image set and probes, verifies the manifest and uploads the metadata
for seven days. It requires no production secrets or remote deployment access.
