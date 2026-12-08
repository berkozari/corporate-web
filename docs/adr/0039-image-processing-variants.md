# ADR-0039: Image Processing and Variants

## Status

Accepted

## Decision

- Fully decode JPEG, PNG and WebP with Sharp before generating variants.
- Limit encoded bytes to 8 MiB, input pixels to 20 million and edges to 12000 pixels.
- Reject animated inputs, including PNG animation chunks.
- Apply EXIF orientation and use raw sRGB pixels; no source metadata is copied to output.
- Generate 320, 960 and 1920 pixel WebP variants without enlarging images.
- Preserve the original private object and recheck its SHA-256 before processing.
- Allocate unique variant object keys per invocation.
- Claim UPLOADED using the existing compare-and-set repository.
- Publish variant rows and READY in one database transaction.
- On confirmed pre-publication failure, attempt to remove only invocation-owned variant keys and mark FAILED.
- On uncertain database commit, retain objects and reconcile later.
- Restrict physical asset deletion while variant rows exist.

## Scope and limitations

The single-instance service is only invoked by an explicit integration smoke test at this stage. Queue integration, retry classification, fencing, crash recovery, orphan reconciliation and public delivery are deferred. The existing low-level repository finishProcessing helper remains for prior lifecycle tests; actual image processing uses the transactional publication service. Original EXIF metadata is retained in the private original. Pixel and processing time limits reduce but do not eliminate resource-exhaustion risk; production worker isolation is required. Sharp timeouts do not cover every native operation or provide a hard process deadline. No malware scanning is provided.
