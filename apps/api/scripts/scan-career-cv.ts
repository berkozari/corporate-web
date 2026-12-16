import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { mkdtemp, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { env } from "../src/config/env.js";
import { assertLocalStorage, parseStorageConfig } from "../src/config/storage.schema.js";
import { prisma, connectDatabase, disconnectDatabase } from "../src/lib/prisma.js";
import { readQuarantinedCareerCv } from "../src/modules/career/career-cv-storage.js";
import { cvStorageKey } from "../src/modules/career/career-cv.js";
const execute = promisify(execFile);
async function main() {
  const [id, ...rest] = process.argv.slice(2);
  if (!id || rest.length) throw new Error("Expected one document UUID");
  cvStorageKey(id);
  const db = new URL(env.DATABASE_URL);
  if (
    env.NODE_ENV === "production" ||
    !["localhost", "127.0.0.1", "[::1]"].includes(db.hostname) ||
    db.port !== "5435" ||
    !["/corporate_web", "/corporate_web_test"].includes(db.pathname)
  )
    throw new Error("Local database required");
  assertLocalStorage(parseStorageConfig());
  await connectDatabase();
  try {
    const row = await prisma.jobApplicationDocument.findUniqueOrThrow({ where: { id } });
    const bytes = await readQuarantinedCareerCv(row);
    const dir = await mkdtemp(join(tmpdir(), "career-cv-scan-"));
    let result: "CLEAN" | "REJECTED";
    try {
      const file = join(dir, "cv.pdf");
      await writeFile(file, bytes, { mode: 0o600, flag: "wx" });
      // Run only on a trusted local operator machine with current ClamAV definitions.
      // Do not use --remove; never log scanner output or document bytes.
      try {
        const scan = await execute(
          "clamscan",
          [
            "--no-summary",
            "--scan-pdf=yes",
            "--fail-if-cvd-older-than=3",
            "--alert-exceeds-max=yes",
            "--alert-encrypted=yes",
            "--max-filesize=10M",
            "--max-scansize=100M",
            "--max-scantime=120000",
            file,
          ],
          { timeout: 90000, maxBuffer: 64 * 1024 },
        );
        if (!scan.stdout.split(/\r?\n/).includes(`${file}: OK`))
          throw new Error("Scanner did not confirm a completed file scan");
        result = "CLEAN";
      } catch (error) {
        if (typeof error === "object" && error !== null && "code" in error && error.code === 1)
          result = "REJECTED";
        else throw new Error("Scanner unavailable or scan failed");
      }
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
    const changed = await prisma.jobApplicationDocument.updateMany({
      where: {
        id,
        status: "QUARANTINED",
        scannedAt: null,
        storageKey: row.storageKey,
        mimeType: row.mimeType,
        sizeBytes: row.sizeBytes,
        checksumSha256: row.checksumSha256,
      },
      data: { status: result, scannedAt: new Date() },
    });
    if (changed.count !== 1) throw new Error("Document changed during scan");
    console.log(`[CAREER_CV_SCAN] ${result}`);
  } finally {
    await disconnectDatabase();
  }
}
main().catch(() => {
  console.error("[CAREER_CV_SCAN] FAIL: scan not completed; check local scanner and configuration");
  process.exitCode = 1;
});
