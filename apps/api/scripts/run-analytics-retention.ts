import { env } from "../src/config/env.js";
import {
  analyticsRetentionSchema,
  assertLocalAnalyticsRetention,
  retentionMode,
} from "../src/modules/retention/analytics-retention-policy.js";
import { runAnalyticsRetention } from "../src/modules/retention/analytics-retention.service.js";

let stage = "initialization";

async function main() {
  stage = "policy-validation";
  const policy = analyticsRetentionSchema.parse(process.env);

  stage = "mode-validation";
  const apply = retentionMode(policy, process.argv.slice(2));

  stage = "local-database-validation";
  assertLocalAnalyticsRetention(env.DATABASE_URL, env.NODE_ENV);

  stage = "prisma-initialization";
  const { prisma } = await import("../src/lib/prisma.js");

  try {
    stage = "retention-transaction";

    const report = await prisma.$transaction(
      (tx) => runAnalyticsRetention(tx, policy, new Date(), apply),
      {
        isolationLevel: "RepeatableRead",
        timeout: 30000,
      },
    );

    console.log("[ANALYTICS_RETENTION]", JSON.stringify(report));
    stage = "disconnect";
  } finally {
    await prisma.$disconnect();
  }
}

void main().catch((error: unknown) => {
  const knownMessages = new Set([
    "Invalid analytics retention arguments",
    "Analytics retention apply disabled",
    "Explicit local development database required",
    "Invalid retention cutoff",
    "Invalid batch limit",
    "Analytics retention already running",
  ]);

  const errorName = error instanceof Error ? error.name : "UnknownError";

  const reason =
    error instanceof Error && knownMessages.has(error.message)
      ? error.message
      : "Unclassified maintenance error";

  const errorCode =
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    typeof error.code === "string" &&
    /^[A-Z0-9_]{1,20}$/.test(error.code)
      ? error.code
      : undefined;

  console.error("[ANALYTICS_RETENTION] FAIL", {
    stage,
    errorName,
    errorCode,
    reason,
    argumentCount: process.argv.slice(2).length,
  });

  process.exitCode = 1;
});
