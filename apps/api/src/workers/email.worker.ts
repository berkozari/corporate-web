import { setTimeout as delay } from "node:timers/promises";
import { env } from "../config/env.js";
import { parseEmailConfig } from "../config/email.schema.js";
import { connectDatabase, disconnectDatabase, prisma } from "../lib/prisma.js";
import { EmailDelivery } from "../modules/email/email-delivery.js";
import {
  EMAIL_DISPATCH_INTERVAL_MS,
  readEmailOutboxPolicy,
} from "../modules/email/email-outbox-policy.js";
import {
  createEmailQueue,
  createEmailWorker,
  dispatchDueEmails,
} from "../modules/email/email-queue.js";

async function main() {
  const policy = readEmailOutboxPolicy(process.env);
  const config = parseEmailConfig(process.env);
  if (!policy.enabled || config.mode === "disabled") {
    console.log("[EMAIL_WORKER] Disabled; pending notifications preserved");
    return;
  }
  const stop = new AbortController();
  const shutdown = () => stop.abort();
  process.once("SIGINT", shutdown);
  process.once("SIGTERM", shutdown);
  let queue: ReturnType<typeof createEmailQueue> | undefined;
  let worker: ReturnType<typeof createEmailWorker> | undefined;
  try {
    await connectDatabase();
    queue = createEmailQueue(env.REDIS_URL);
    worker = createEmailWorker(env.REDIS_URL, prisma, new EmailDelivery(config), policy);
    console.log("[EMAIL_WORKER] Started");
    while (!stop.signal.aborted) {
      try {
        const result = await dispatchDueEmails(prisma, queue);
        if (result.uncertain)
          console.warn(`[EMAIL_WORKER] Expired claims marked uncertain: ${result.uncertain}`);
      } catch {
        console.error("[EMAIL_WORKER] Dispatch failed; will reconcile again");
      }
      try {
        await delay(EMAIL_DISPATCH_INTERVAL_MS, undefined, { signal: stop.signal });
      } catch (error) {
        if (!stop.signal.aborted) throw error;
      }
    }
  } finally {
    try {
      if (worker) await worker.close();
    } finally {
      try {
        if (queue) await queue.close();
      } finally {
        await disconnectDatabase();
      }
    }
    process.removeListener("SIGINT", shutdown);
    process.removeListener("SIGTERM", shutdown);
  }
}
void main().catch(() => {
  console.error("[EMAIL_WORKER] Fatal startup or shutdown error");
  process.exitCode = 1;
});
