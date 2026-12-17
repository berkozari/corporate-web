import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  createReadStream,
  existsSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const project = "corporate-web-production-buildcheck";
const digestPattern = /^[a-f0-9]{64}$/;
const commitPattern = /^[a-f0-9]{40}$/;
const platformPattern = /^(amd64|arm64)$/;
const manifestName = "manifest.json";
const archiveName = "images.tar";
const checksumName = "SHA256SUMS";
export const targets = Object.freeze({
  api: "node",
  "media-worker": "node",
  "publication-worker": "node",
  worker: "node",
  web: "node",
  admin: "nginx",
  migrate: "node",
  proxy: "",
});

const sha256 = (bytes) => createHash("sha256").update(bytes).digest("hex");
const imageRef = (service) => `${project}-${service}:latest`;
const requireCondition = (condition, message) => {
  if (!condition) throw new Error(message);
};

function exactKeys(value, keys) {
  return (
    value !== null &&
    typeof value === "object" &&
    !Array.isArray(value) &&
    Object.keys(value).length === keys.length &&
    keys.every((key) => Object.hasOwn(value, key))
  );
}

export function parseInspection(service, output) {
  requireCondition(Object.hasOwn(targets, service), "Unknown service");
  const [id, os, architecture, user, size, ...extra] = output.trimEnd().split("|");
  const bytes = Number(size);
  requireCondition(
    extra.length === 0 &&
      /^sha256:[a-f0-9]{64}$/.test(id ?? "") &&
      os === "linux" &&
      platformPattern.test(architecture ?? "") &&
      user === targets[service] &&
      /^\d+$/.test(size ?? "") &&
      Number.isSafeInteger(bytes) &&
      bytes > 0,
    `Invalid image metadata or runtime user: ${service}`,
  );
  return { service, ref: imageRef(service), id, os, architecture, user, bytes };
}

export function validateManifest(manifest, { archive = false, expectedCommit } = {}) {
  requireCondition(
    exactKeys(manifest, ["schemaVersion", "source", "images", "archive"]),
    "Invalid manifest shape",
  );
  requireCondition(manifest.schemaVersion === 1, "Invalid manifest version");
  requireCondition(
    exactKeys(manifest.source, ["commit", "dirty"]) &&
      commitPattern.test(manifest.source.commit) &&
      typeof manifest.source.dirty === "boolean",
    "Invalid source metadata",
  );
  if (expectedCommit !== undefined) {
    requireCondition(
      commitPattern.test(expectedCommit) &&
        manifest.source.commit === expectedCommit &&
        !manifest.source.dirty,
      "Artifact source does not match the expected clean commit",
    );
  }
  requireCondition(
    Array.isArray(manifest.images) && manifest.images.length === Object.keys(targets).length,
    "Incomplete image set",
  );
  const seen = new Set();
  for (const image of manifest.images) {
    requireCondition(
      exactKeys(image, ["service", "ref", "id", "os", "architecture", "user", "bytes"]),
      "Invalid image record",
    );
    requireCondition(!seen.has(image.service), "Duplicate image service");
    const parsed = parseInspection(
      image.service,
      [image.id, image.os, image.architecture, image.user, image.bytes].join("|"),
    );
    requireCondition(
      Object.keys(parsed).every((key) => image[key] === parsed[key]),
      "Invalid image reference or fields",
    );
    seen.add(image.service);
  }
  requireCondition(
    new Set(manifest.images.map((image) => image.architecture)).size === 1,
    "Mixed image architectures",
  );
  if (archive) {
    const entry = manifest.archive;
    requireCondition(
      exactKeys(entry, ["file", "bytes", "sha256"]) &&
        entry.file === archiveName &&
        Number.isSafeInteger(entry.bytes) &&
        entry.bytes > 0 &&
        digestPattern.test(entry.sha256),
      "Invalid archive metadata",
    );
  } else {
    requireCondition(manifest.archive === null, "Unexpected archive metadata");
  }
  return manifest;
}

function regularFile(path) {
  const stat = lstatSync(path);
  requireCondition(stat.isFile() && !stat.isSymbolicLink(), "Expected a regular artifact file");
  return stat;
}

async function hashFile(path) {
  const stat = regularFile(path);
  const hash = createHash("sha256");
  let bytes = 0;
  for await (const chunk of createReadStream(path)) {
    hash.update(chunk);
    bytes += chunk.length;
  }
  requireCondition(bytes === stat.size, "Artifact changed during hashing");
  return { bytes, sha256: hash.digest("hex") };
}

export function checksumText(manifestBytes, archive = null) {
  return `${sha256(manifestBytes)}  ${manifestName}\n${archive ? `${archive.sha256}  ${archiveName}\n` : ""}`;
}

export async function verifyArtifacts(directory, options = {}) {
  const path = join(directory, manifestName);
  requireCondition(regularFile(path).size <= 65536, "Manifest is too large");
  const bytes = readFileSync(path);
  const manifest = validateManifest(JSON.parse(bytes.toString("utf8")), options);
  const checksumPath = join(directory, checksumName);
  requireCondition(regularFile(checksumPath).size <= 1024, "Checksum file is too large");
  requireCondition(
    readFileSync(checksumPath, "utf8") === checksumText(bytes, manifest.archive),
    "Checksum list mismatch",
  );
  if (options.archive) {
    const actual = await hashFile(join(directory, archiveName));
    requireCondition(
      actual.bytes === manifest.archive.bytes && actual.sha256 === manifest.archive.sha256,
      "Image archive checksum mismatch",
    );
  }
  return manifest;
}

function run(command, args, capture = false) {
  return execFileSync(command, args, {
    cwd: root,
    encoding: "utf8",
    stdio: ["ignore", capture ? "pipe" : "inherit", "inherit"],
    maxBuffer: 1024 * 1024,
  });
}

function sourceMetadata() {
  return {
    commit: run("git", ["rev-parse", "HEAD"], true).trim(),
    dirty: run("git", ["status", "--porcelain", "--untracked-files=normal"], true).length > 0,
  };
}

function inspectImages() {
  return Object.keys(targets).map((service) =>
    parseInspection(
      service,
      run(
        "docker",
        [
          "image",
          "inspect",
          "--format",
          '{{.Id}}|{{.Os}}|{{.Architecture}}|{{or (index .Config "User") ""}}|{{.Size}}',
          imageRef(service),
        ],
        true,
      ),
    ),
  );
}

function probeImages(images) {
  const nodeProbes = {
    api: ["dist/index.js"],
    "media-worker": ["dist/workers/media.worker.js"],
    "publication-worker": ["dist/workers/publication.worker.js"],
    worker: ["dist/index.js"],
    web: ["server.js", ".next/static"],
    migrate: ["prisma7.config.ts", "prisma/migrations"],
  };
  for (const image of images) {
    const base = ["run", "--rm", "--network", "none", "--pull", "never"];
    if (Object.hasOwn(nodeProbes, image.service)) {
      const code = `const fs=require('node:fs');if(process.getuid()===0)process.exit(1);for(const p of ${JSON.stringify(nodeProbes[image.service])})fs.accessSync(p);`;
      run("docker", [...base, "--entrypoint", "node", image.id, "-e", code]);
    } else if (image.service === "admin") {
      run("docker", [
        ...base,
        "--entrypoint",
        "sh",
        image.id,
        "-ec",
        'test "$(id -u)" != 0 && test -r /usr/share/nginx/html/index.html && nginx -t',
      ]);
    } else {
      run("docker", [...base, "--entrypoint", "nginx", image.id, "-v"]);
    }
    console.log(`[IMAGE_PROBE] PASS: ${image.service}`);
  }
}

function safeDirectory(path) {
  mkdirSync(path, { recursive: true });
  const stat = lstatSync(path);
  requireCondition(stat.isDirectory() && !stat.isSymbolicLink(), "Unsafe artifact directory");
}

async function buildArtifacts(directory, options) {
  // Fixture-only build: no production env, service startup, migration or registry push.
  const source = sourceMetadata();
  if (options.expectedCommit) {
    requireCondition(
      source.commit === options.expectedCommit && !source.dirty,
      "CI requires a clean expected commit",
    );
  }
  run(process.execPath, ["scripts/production-compose.mjs", "fixture-config"]);
  run(process.execPath, ["scripts/production-compose.mjs", "fixture-build"]);
  const images = inspectImages();
  probeImages(images);
  const parent = join(root, ".ci-logs");
  safeDirectory(parent);
  safeDirectory(directory);
  const temporary = mkdtempSync(join(parent, "production-image-tmp-"));
  try {
    let archive = null;
    if (options.archive) {
      const file = join(temporary, archiveName);
      run("docker", ["image", "save", "--output", file, ...images.map((image) => image.ref)]);
      archive = { file: archiveName, ...(await hashFile(file)) };
    }
    requireCondition(
      JSON.stringify(inspectImages()) === JSON.stringify(images),
      "Image metadata changed during build verification",
    );
    requireCondition(
      JSON.stringify(sourceMetadata()) === JSON.stringify(source),
      "Source status changed during build",
    );
    const manifest = validateManifest({ schemaVersion: 1, source, images, archive }, options);
    const bytes = Buffer.from(`${JSON.stringify(manifest, null, 2)}\n`);
    writeFileSync(join(temporary, manifestName), bytes, { mode: 0o600 });
    writeFileSync(join(temporary, checksumName), checksumText(bytes, archive), { mode: 0o600 });
    await verifyArtifacts(temporary, options);
    for (const name of [manifestName, checksumName, ...(options.archive ? [archiveName] : [])]) {
      const destination = join(directory, name);
      if (existsSync(destination)) regularFile(destination);
      renameSync(join(temporary, name), destination);
    }
    await verifyArtifacts(directory, options);
  } finally {
    rmSync(temporary, { recursive: true, force: true });
  }
}

async function main() {
  const [command, ...args] = process.argv.slice(2);
  requireCondition(
    ["build", "verify"].includes(command) &&
      args.every((arg) => arg === "--archive" || arg === "--ci") &&
      new Set(args).size === args.length,
    "Usage: build|verify [--archive] [--ci]",
  );
  const archive = args.includes("--archive");
  const ci = args.includes("--ci");
  if (ci) requireCondition(commitPattern.test(process.env.GITHUB_SHA ?? ""), "Missing CI commit");
  const options = { archive, expectedCommit: ci ? process.env.GITHUB_SHA : undefined };
  const directory = join(
    root,
    ".ci-logs",
    archive ? "production-image-archive" : "production-images",
  );
  if (command === "build") await buildArtifacts(directory, options);
  const manifest = await verifyArtifacts(directory, options);
  console.log(
    `[PRODUCTION_IMAGES] PASS: ${manifest.images.length} images; SHA-256 verified; ${archive ? "archive included" : "metadata only"}`,
  );
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    await main();
  } catch {
    console.error(
      "[PRODUCTION_IMAGES] FAIL: check build/probe output, source commit, image metadata and artifact checksums",
    );
    process.exitCode = 1;
  }
}
