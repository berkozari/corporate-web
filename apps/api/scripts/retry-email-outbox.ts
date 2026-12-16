import { z } from "zod";
import { env } from "../src/config/env.js";
import { connectDatabase, disconnectDatabase, prisma } from "../src/lib/prisma.js";
import { retryFailedEmail } from "../src/modules/email/email-outbox.js";
async function main() {
  const id = z.uuid().parse(process.argv[2]);
  const url = new URL(env.DATABASE_URL);
  if (
    env.NODE_ENV === "production" ||
    !["localhost", "127.0.0.1", "[::1]"].includes(url.hostname) ||
    url.port !== "5435" ||
    !["/corporate_web", "/corporate_web_test"].includes(url.pathname)
  )
    throw new Error("Local operator command only");
  try {
    await connectDatabase();
    if (!(await retryFailedEmail(prisma, id)))
      throw new Error("Only FAILED notifications can be retried");
    console.log("[EMAIL_RETRY] Scheduled; no SMTP call performed");
  } finally {
    await disconnectDatabase();
  }
}
void main().catch(() => {
  console.error("[EMAIL_RETRY] Refused or failed");
  process.exitCode = 1;
});
