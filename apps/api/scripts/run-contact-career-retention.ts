import { ListObjectsV2Command, GetBucketVersioningCommand } from "@aws-sdk/client-s3";
import { env } from "../src/config/env.js";
import { parseStorageConfig, assertLocalStorage } from "../src/config/storage.schema.js";
import { createS3Client } from "../src/lib/storage/s3-storage.js";
import { connectDatabase, disconnectDatabase, prisma } from "../src/lib/prisma.js";
import { deleteCareerCv } from "../src/modules/career/career-cv-storage.js";
import { mayApply, orphanId, retentionSchema } from "../src/modules/retention/retention-policy.js";
import { runRetention } from "../src/modules/retention/retention.service.js";

async function main() {
  const policy = retentionSchema.parse(process.env);
  const apply = mayApply(policy, process.argv.slice(2));
  const db = new URL(env.DATABASE_URL);
  if (
    env.NODE_ENV === "production" ||
    !["localhost", "127.0.0.1", "[::1]"].includes(db.hostname) ||
    db.port !== "5435" ||
    !["/corporate_web", "/corporate_web_test"].includes(db.pathname)
  )
    throw new Error("Local database required");
  const config = parseStorageConfig();
  assertLocalStorage(config);
  if (policy.CONTACT_CAREER_RETENTION_ENABLED !== "true") {
    console.log("[RETENTION] Disabled");
    return;
  }
  const client = createS3Client(config);
  try {
    await connectDatabase();
    if (apply) {
      const versioning = await client.send(
        new GetBucketVersioningCommand({ Bucket: config.S3_BUCKET }),
        { abortSignal: AbortSignal.timeout(15000) },
      );
      if (versioning.Status) throw new Error("Versioned bucket requires separate deletion policy");
    }
    const now = new Date();
    // Report-only: upload precedes database commit. Age alone cannot prove an orphan.
    let token: string | undefined;
    let orphanCandidates = 0;
    let pages = 0;
    do {
      const page = await client.send(
        new ListObjectsV2Command({
          Bucket: config.S3_BUCKET,
          Prefix: "career/cv/",
          MaxKeys: 100,
          ContinuationToken: token,
        }),
        { abortSignal: AbortSignal.timeout(15000) },
      );
      const keys = (page.Contents ?? [])
        .filter(
          (item) =>
            item.Key &&
            orphanId(item.Key) &&
            item.LastModified &&
            item.LastModified.getTime() <=
              now.getTime() - policy.CAREER_ORPHAN_CV_GRACE_HOURS * 3600000,
        )
        .flatMap((item) => (item.Key ? [item.Key] : []));
      const referenced = await prisma.jobApplicationDocument.findMany({
        where: { storageKey: { in: keys } },
        select: { storageKey: true },
      });
      const known = new Set(referenced.map((row) => row.storageKey));
      orphanCandidates += keys.filter((key) => !known.has(key)).length;
      token = page.NextContinuationToken;
      if (page.IsTruncated && !token) throw new Error("Incomplete storage listing");
      pages++;
    } while (token && pages < 100);
    const report = await runRetention(prisma, policy, apply, deleteCareerCv, now);
    console.log(
      "[RETENTION]",
      JSON.stringify({
        mode: apply ? "APPLY" : "DRY_RUN",
        ...report,
        orphanCandidates,
        orphanScanComplete: !token,
      }),
    );
    if (report.failures) process.exitCode = 1;
  } finally {
    client.destroy();
    await disconnectDatabase();
  }
}
void main().catch(() => {
  console.error("[RETENTION] FAIL: configuration or maintenance error");
  process.exitCode = 1;
});
