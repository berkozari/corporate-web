import "dotenv/config";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { setTimeout as delay } from "node:timers/promises";
import { z } from "zod";
import { parseEmailConfig } from "../src/config/email.schema.js";
import { EmailDelivery } from "../src/modules/email/email-delivery.js";
import { renderEmail, type EmailKind } from "../src/modules/email/email-templates.js";

const addressSchema = z.object({ Address: z.string() });
const listSchema = z.object({
  messages: z.array(
    z.object({
      ID: z.string().min(1),
      From: addressSchema,
      To: z.array(addressSchema),
      Subject: z.string(),
    }),
  ),
});
const detailSchema = z.object({
  From: addressSchema,
  To: z.array(addressSchema),
  Subject: z.string(),
  Text: z.string(),
  HTML: z.string(),
  Attachments: z.array(z.unknown()).nullish(),
});
const kinds: EmailKind[] = [
  "CONTACT_ACKNOWLEDGMENT",
  "APPLICATION_ACKNOWLEDGMENT",
  "CONTACT_ADMIN_NOTIFICATION",
  "APPLICATION_ADMIN_NOTIFICATION",
];
const normalizeText = (value: string) => value.replace(/\r\n/g, "\n").trim();
let completedChecks = 0;

async function main() {
  if (process.env.NODE_ENV === "production") throw new Error("Local Mailpit test only");
  const port = z.coerce
    .number()
    .int()
    .min(1)
    .max(65535)
    .parse(process.env.MAILPIT_UI_PORT ?? "8025");
  const smtpPort = z.coerce
    .number()
    .int()
    .min(1)
    .max(65535)
    .parse(process.env.MAILPIT_SMTP_PORT ?? "1025");
  const base = `http://127.0.0.1:${port}`;
  const token = randomUUID();
  const from = `sender-${token}@example.invalid`;
  const contactAdminTo = `contact-admin-${token}@example.invalid`;
  const careerAdminTo = `career-admin-${token}@example.invalid`;
  const config = parseEmailConfig({
    NODE_ENV: "test",
    EMAIL_MODE: "mailpit",
    EMAIL_FROM: from,
    EMAIL_CONTACT_ADMIN_TO: contactAdminTo,
    EMAIL_CAREER_ADMIN_TO: careerAdminTo,
    SMTP_PORT: String(smtpPort),
  });
  const delivery = new EmailDelivery(config);
  const ids = new Set<string>();
  const targets = new Set<string>();
  async function read(path: string): Promise<unknown> {
    const response = await fetch(`${base}${path}`, {
      signal: AbortSignal.timeout(5000),
      redirect: "error",
    });
    if (!response.ok) throw new Error("Mailpit HTTP request failed");
    return response.json() as Promise<unknown>;
  }
  async function search(recipient: string) {
    const result = listSchema.parse(
      await read(
        `/api/v1/search?${new URLSearchParams({ query: `to:${recipient}`, limit: "50" })}`,
      ),
    );
    // Match our unique sender AND single exact recipient, not unrelated inbox messages.
    return result.messages.filter(
      (m) => m.From.Address === from && m.To.length === 1 && m.To[0]?.Address === recipient,
    );
  }
  let testFailure: { error: unknown } | undefined;

  try {
    for (const kind of kinds) {
      for (const locale of ["en", "tr"] as const) {
        const isAdmin = kind.endsWith("ADMIN_NOTIFICATION");
        const recipient =
          kind === "CONTACT_ADMIN_NOTIFICATION"
            ? contactAdminTo
            : kind === "APPLICATION_ADMIN_NOTIFICATION"
              ? careerAdminTo
              : `recipient-${kind === "CONTACT_ACKNOWLEDGMENT" ? "contact" : "career"}-${locale}-${token}@example.invalid`;
        targets.add(recipient);
        const notificationId = randomUUID();
        const expected = renderEmail(kind, locale);
        const result = await delivery.send({
          kind,
          locale,
          notificationId,
          ...(isAdmin ? {} : { recipient }),
        });
        assert.equal(result.messageId, `<${notificationId}@example.invalid>`);
        let matching: Awaited<ReturnType<typeof search>> = [];
        for (let attempt = 0; attempt < 20; attempt++) {
          const found = await search(recipient);
          for (const item of found) ids.add(item.ID);
          matching = found.filter((item) => item.Subject === expected.subject);
          if (matching.length > 0) break;
          await delay(250);
        }
        assert.equal(matching.length, 1, "Exactly one captured message expected");
        const item = matching[0];
        assert.ok(item);
        const message = detailSchema.parse(
          await read(`/api/v1/message/${encodeURIComponent(item.ID)}`),
        );
        assert.equal(message.From.Address, from);
        assert.equal(message.To.length, 1);
        assert.equal(message.To[0]?.Address, recipient);
        assert.equal(message.Subject, expected.subject);
        assert.equal(normalizeText(message.Text), expected.text);
        assert.equal(normalizeText(message.HTML), expected.html);
        assert.equal(message.Attachments?.length ?? 0, 0);
      }
      completedChecks++;
      console.log(`[EMAIL_MAILPIT] PASS ${kind} en/tr`);
    }
  } catch (error) {
    testFailure = { error };
  }

  try {
    // Discover and delete only this run's messages.
    for (const target of targets) {
      for (const item of await search(target)) {
        ids.add(item.ID);
      }
    }

    if (ids.size > 0) {
      const response = await fetch(`${base}/api/v1/messages`, {
        method: "DELETE",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ IDs: [...ids] }),
        signal: AbortSignal.timeout(5000),
        redirect: "error",
      });

      if (!response.ok) {
        throw new Error("Mailpit fixture cleanup failed");
      }

      for (const target of targets) {
        assert.equal((await search(target)).length, 0, "Fixture cleanup incomplete");
      }
    }
  } catch (cleanupError) {
    if (!testFailure) {
      throw cleanupError;
    }

    console.error("[EMAIL_MAILPIT] Fixture cleanup failed");
  }

  if (testFailure) {
    throw testFailure.error;
  }

  completedChecks++;
  console.log("[EMAIL_MAILPIT] 5/5 checks passed (8 synthetic messages)");
}
main().catch((error: unknown) => {
  console.error("[EMAIL_MAILPIT] FAIL", {
    completedChecks,
    errorName: error instanceof Error ? error.name : "UnknownError",
  });
  process.exitCode = 1;
});
