import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import {
  checksumText,
  parseInspection,
  targets,
  validateManifest,
  verifyArtifacts,
} from "./production-image-artifacts.mjs";

const commit = "a".repeat(40);
const id = `sha256:${"b".repeat(64)}`;
const manifest = () => ({
  schemaVersion: 1,
  source: { commit, dirty: false },
  images: Object.entries(targets).map(([service, user]) =>
    parseInspection(service, `${id}|linux|arm64|${user}|1234\n`),
  ),
  archive: null,
});

function files(t, data) {
  const directory = mkdtempSync(join(tmpdir(), "image-artifacts-test-"));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const bytes = Buffer.from(JSON.stringify(data));
  writeFileSync(join(directory, "manifest.json"), bytes);
  writeFileSync(join(directory, "SHA256SUMS"), checksumText(bytes, data.archive));
  return directory;
}

test("accepts all eight Linux image records and a clean expected commit", () => {
  const input = manifest();
  assert.equal(validateManifest(input, { expectedCommit: commit }).images.length, 8);
  assert.equal(input.images.find((image) => image.service === "proxy").user, "");
});

test("rejects root application users, malformed image IDs, wrong OS and invalid size", () => {
  for (const output of [
    `${id}|linux|arm64||123`,
    `bad|linux|arm64|node|123`,
    `${id}|windows|amd64|node|123`,
    `${id}|linux|arm64|node|0`,
    `${id}|linux|arm64|node|1e3`,
  ]) {
    assert.throws(() => parseInspection("api", output), /Invalid image metadata/);
  }
});

test("rejects missing, duplicate, renamed and mixed-platform images", () => {
  const missing = manifest();
  missing.images.pop();
  assert.throws(() => validateManifest(missing), /Incomplete/);
  const duplicate = manifest();
  duplicate.images[1] = duplicate.images[0];
  assert.throws(() => validateManifest(duplicate), /Duplicate/);
  const renamed = manifest();
  renamed.images[0].ref = "foreign:latest";
  assert.throws(() => validateManifest(renamed), /Invalid image reference/);
  const mixed = manifest();
  mixed.images[0].architecture = "amd64";
  assert.throws(() => validateManifest(mixed), /Mixed image architectures/);
});

test("records dirty local builds but rejects dirty or mismatched CI provenance", () => {
  const input = manifest();
  input.source.dirty = true;
  assert.equal(validateManifest(input).source.dirty, true);
  assert.throws(() => validateManifest(input, { expectedCommit: commit }), /expected clean commit/);
  input.source.dirty = false;
  assert.throws(
    () => validateManifest(input, { expectedCommit: "c".repeat(40) }),
    /expected clean commit/,
  );
});

test("verifies metadata checksum and rejects a modified manifest", async (t) => {
  const input = manifest();
  const directory = files(t, input);
  assert.deepEqual(await verifyArtifacts(directory), input);
  input.images[0].bytes += 1;
  writeFileSync(join(directory, "manifest.json"), JSON.stringify(input));
  await assert.rejects(verifyArtifacts(directory), /Checksum list mismatch/);
});

test("rejects a missing checksum and an unexpected archive", async (t) => {
  const directory = files(t, manifest());
  rmSync(join(directory, "SHA256SUMS"));
  await assert.rejects(verifyArtifacts(directory), /ENOENT/);
  const input = manifest();
  input.archive = { file: "images.tar", bytes: 1, sha256: "d".repeat(64) };
  assert.throws(() => validateManifest(input), /Unexpected archive/);
});

test("verifies archive bytes and detects tampering or missing archive", async (t) => {
  const input = manifest();
  const content = Buffer.from("synthetic archive bytes");
  input.archive = {
    file: "images.tar",
    bytes: content.length,
    sha256: createHash("sha256").update(content).digest("hex"),
  };
  const directory = files(t, input);
  await assert.rejects(verifyArtifacts(directory, { archive: true }), /ENOENT/);
  writeFileSync(join(directory, "images.tar"), content);
  assert.deepEqual(await verifyArtifacts(directory, { archive: true }), input);
  writeFileSync(join(directory, "images.tar"), Buffer.alloc(content.length));
  await assert.rejects(
    verifyArtifacts(directory, { archive: true }),
    /Image archive checksum mismatch/,
  );
});

test("rejects arbitrary archive paths", () => {
  const input = manifest();
  input.archive = { file: "../private.tar", bytes: 1, sha256: "e".repeat(64) };
  assert.throws(() => validateManifest(input, { archive: true }), /Invalid archive metadata/);
});
