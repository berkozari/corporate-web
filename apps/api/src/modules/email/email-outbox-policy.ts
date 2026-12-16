import { z } from "zod";
import type { EmailKind } from "./email-templates.js";

export const EMAIL_MAX_ATTEMPTS = 5;
export const EMAIL_LEASE_MS = 5 * 60_000;
export const EMAIL_DISPATCH_INTERVAL_MS = 5000;
export const EMAIL_QUEUE = "transactional-email";
export const EMAIL_JOB = "deliver-email";
export const emailOutboxFlagsSchema = z.object({
  EMAIL_OUTBOX_ENABLED: z.enum(["true", "false"]).default("false"),
  EMAIL_ACKNOWLEDGMENTS_ENABLED: z.enum(["true", "false"]).default("false"),
});
export type EmailOutboxPolicy = { enabled: boolean; acknowledgments: boolean };
export function readEmailOutboxPolicy(
  source: Record<string, string | undefined>,
): EmailOutboxPolicy {
  const flags = emailOutboxFlagsSchema.safeParse(source);
  if (!flags.success) throw new Error("Invalid email outbox configuration");
  return {
    enabled: flags.data.EMAIL_OUTBOX_ENABLED === "true",
    acknowledgments: flags.data.EMAIL_ACKNOWLEDGMENTS_ENABLED === "true",
  };
}
export function notificationKinds(
  owner: "contact" | "application",
  policy: EmailOutboxPolicy,
): EmailKind[] {
  if (!policy.enabled) return [];
  if (owner === "contact")
    return policy.acknowledgments
      ? ["CONTACT_ADMIN_NOTIFICATION", "CONTACT_ACKNOWLEDGMENT"]
      : ["CONTACT_ADMIN_NOTIFICATION"];
  return policy.acknowledgments
    ? ["APPLICATION_ADMIN_NOTIFICATION", "APPLICATION_ACKNOWLEDGMENT"]
    : ["APPLICATION_ADMIN_NOTIFICATION"];
}
export const emailJobSchema = z.strictObject({
  id: z.uuid(),
  generation: z.number().int().min(0).max(2147483646),
});
export type EmailJob = z.infer<typeof emailJobSchema>;
export function emailJobId(input: EmailJob): string {
  const job = emailJobSchema.parse(input);
  return `email-${job.id}-${job.generation}`;
}
export function emailRetryDelay(attempt: number): number {
  if (!Number.isInteger(attempt) || attempt < 1 || attempt >= EMAIL_MAX_ATTEMPTS)
    throw new Error("Invalid email retry attempt");
  return 30_000 * 2 ** (attempt - 1);
}
