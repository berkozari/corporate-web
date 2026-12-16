import { z } from "zod";

// One mailbox only: never accept display names, recipient lists or header controls.
export const emailMailboxSchema = z
  .string()
  .max(254)
  .refine((value) => {
    const localPart = value.split("@")[0];
    return (
      localPart !== undefined &&
      localPart.length <= 64 &&
      [...value].every((char) => {
        const code = char.charCodeAt(0);
        return code >= 33 && code <= 126;
      }) &&
      z.email().safeParse(value).success
    );
  }, "Expected a single email address");

const hostSchema = z
  .string()
  .min(1)
  .max(253)
  .refine((value) => /^[A-Za-z0-9.-]+$/.exec(value)?.[0] === value);
const configSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  EMAIL_MODE: z.enum(["disabled", "mailpit", "smtp"]).default("disabled"),
  EMAIL_FROM: emailMailboxSchema.optional(),
  EMAIL_CONTACT_ADMIN_TO: emailMailboxSchema.optional(),
  EMAIL_CAREER_ADMIN_TO: emailMailboxSchema.optional(),
  SMTP_HOST: hostSchema.optional(),
  SMTP_PORT: z.coerce.number().int().min(1).max(65535).optional(),
  SMTP_SECURITY: z.enum(["starttls", "tls"]).default("starttls"),
  SMTP_USER: z.string().min(1).max(512).optional(),
  SMTP_PASSWORD: z.string().min(1).max(4096).optional(),
});

export type EnabledEmailConfig = {
  mode: "mailpit" | "smtp";
  from: string;
  contactAdminTo: string;
  careerAdminTo: string;
  host: string;
  port: number;
  security: "local" | "starttls" | "tls";
  auth?: { user: string; pass: string };
};
export type EmailConfig = { mode: "disabled" } | EnabledEmailConfig;

export function parseEmailConfig(source: Record<string, string | undefined>): EmailConfig {
  const parsed = configSchema.safeParse(source);
  // Never expose env contents, passwords or addresses in errors.
  if (!parsed.success) throw new Error("Invalid email configuration");
  const value = parsed.data;
  if (value.EMAIL_MODE === "disabled") return { mode: "disabled" };
  if (!value.EMAIL_FROM || !value.EMAIL_CONTACT_ADMIN_TO || !value.EMAIL_CAREER_ADMIN_TO) {
    throw new Error("Email sender and notification recipients are required");
  }
  const common = {
    from: value.EMAIL_FROM,
    contactAdminTo: value.EMAIL_CONTACT_ADMIN_TO,
    careerAdminTo: value.EMAIL_CAREER_ADMIN_TO,
  };
  if (value.EMAIL_MODE === "mailpit") {
    if (
      value.NODE_ENV === "production" ||
      (value.SMTP_HOST && !["localhost", "127.0.0.1"].includes(value.SMTP_HOST)) ||
      value.SMTP_USER ||
      value.SMTP_PASSWORD
    ) {
      throw new Error("Mailpit transport is local development only");
    }
    return {
      ...common,
      mode: "mailpit",
      host: "127.0.0.1",
      port: value.SMTP_PORT ?? 1025,
      security: "local",
    };
  }
  if (
    !value.SMTP_HOST ||
    !value.SMTP_PORT ||
    Boolean(value.SMTP_USER) !== Boolean(value.SMTP_PASSWORD)
  ) {
    throw new Error("Incomplete SMTP configuration");
  }
  return {
    ...common,
    mode: "smtp",
    host: value.SMTP_HOST,
    port: value.SMTP_PORT,
    security: value.SMTP_SECURITY,
    ...(value.SMTP_USER && value.SMTP_PASSWORD
      ? { auth: { user: value.SMTP_USER, pass: value.SMTP_PASSWORD } }
      : {}),
  };
}
