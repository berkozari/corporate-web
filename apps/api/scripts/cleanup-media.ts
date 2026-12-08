import assert from "node:assert/strict";
import { env } from "../src/config/env.js";
import { parseStorageConfig, assertLocalStorage } from "../src/config/storage.schema.js";
import { createS3Storage } from "../src/lib/storage/s3-storage.js";
import { connectDatabase, disconnectDatabase } from "../src/lib/prisma.js";
import { cleanupCutoff, cleanupAction } from "../src/modules/media/media-cleanup-policy.js";
import { findCleanupCandidates, cleanMediaAsset } from "../src/modules/media/media-cleanup.js";

async function main() {
  const args = process.argv.slice(2);
  assert.ok(
    args.length === 0 || (args.length === 1 && args[0] === "--apply"),
    "Expected no arguments or --apply",
  );
  const apply = args[0] === "--apply";
  const db = new URL(env.DATABASE_URL);
  assert.ok(
    env.NODE_ENV !== "production" &&
      ["localhost", "127.0.0.1", "[::1]"].includes(db.hostname) &&
      db.port === "5435" &&
      ["/corporate_web", "/corporate_web_test"].includes(db.pathname),
    "Local database required",
  );
  const config = parseStorageConfig();
  assertLocalStorage(config);
  const now = new Date();
  const cutoff = cleanupCutoff(now);
  try {
    await connectDatabase();
    const candidates = await findCleanupCandidates(cutoff);
    console.log(`[MEDIA_CLEANUP] ${apply ? "APPLY" : "DRY_RUN"}: ${candidates.length} candidates`);
    for (const asset of candidates)
      console.log(`[MEDIA_CLEANUP] ${asset.id}: ${cleanupAction(asset, cutoff)}`);
    if (!apply) return;
    const storage = createS3Storage(config);
    let failed = 0;
    try {
      await storage.checkBucket();
      for (const asset of candidates) {
        try {
          const result = await cleanMediaAsset(asset.id, storage, now);
          console.log(`[MEDIA_CLEANUP] ${asset.id}: ${result}`);
        } catch {
          failed++;
          console.error(`[MEDIA_CLEANUP] ${asset.id}: cleanup failed; retryable`);
        }
      }
    } finally {
      storage.close();
    }
    if (failed > 0) throw new Error("Some cleanup operations failed");
    console.log("[MEDIA_CLEANUP] PASS");
  } finally {
    await disconnectDatabase();
  }
}
void main().catch(() => {
  console.error("[MEDIA_CLEANUP] FAIL: configuration or cleanup error");
  process.exitCode = 1;
});
