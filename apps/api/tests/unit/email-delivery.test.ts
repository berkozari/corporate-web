import { describe, expect, it } from "vitest";
import { randomUUID } from "node:crypto";
import { parseEmailConfig, type EnabledEmailConfig } from "../../src/config/email.schema.js";
import {
  buildEmailMessage,
  EmailDelivery,
  smtpOptions,
} from "../../src/modules/email/email-delivery.js";
import {
  emailNotificationSchema,
  renderEmail,
  type EmailKind,
} from "../../src/modules/email/email-templates.js";

const localEnv = {
  EMAIL_MODE: "mailpit",
  EMAIL_FROM: "sender@example.invalid",
  EMAIL_CONTACT_ADMIN_TO: "contact@example.invalid",
  EMAIL_CAREER_ADMIN_TO: "career@example.invalid",
};
function local(): EnabledEmailConfig {
  const config = parseEmailConfig(localEnv);
  if (config.mode === "disabled") throw new Error("Expected mailpit config");
  return config;
}
const id = randomUUID();
const kinds: EmailKind[] = [
  "CONTACT_ACKNOWLEDGMENT",
  "APPLICATION_ACKNOWLEDGMENT",
  "CONTACT_ADMIN_NOTIFICATION",
  "APPLICATION_ADMIN_NOTIFICATION",
];

describe("email delivery foundation", () => {
  it("defaults to disabled and rejects sending", async () => {
    const config = parseEmailConfig({});
    expect(config).toEqual({ mode: "disabled" });
    await expect(new EmailDelivery(config).send({})).rejects.toMatchObject({
      code: "EMAIL_DISABLED",
    });
  });
  it("restricts Mailpit to local development", () => {
    expect(local()).toMatchObject({ host: "127.0.0.1", port: 1025, security: "local" });
    expect(() => parseEmailConfig({ ...localEnv, NODE_ENV: "production" })).toThrow();
    expect(() => parseEmailConfig({ ...localEnv, SMTP_HOST: "remote.example.invalid" })).toThrow();
    expect(() =>
      parseEmailConfig({ ...localEnv, SMTP_USER: "user", SMTP_PASSWORD: "secret" }),
    ).toThrow();
  });
  it("requires complete sender and SMTP configuration", () => {
    expect(() => parseEmailConfig({ EMAIL_MODE: "mailpit" })).toThrow();
    expect(() => parseEmailConfig({ ...localEnv, EMAIL_MODE: "smtp" })).toThrow();
    expect(() =>
      parseEmailConfig({
        ...localEnv,
        EMAIL_MODE: "smtp",
        SMTP_HOST: "smtp.example.invalid",
        SMTP_PORT: "587",
        SMTP_USER: "user",
      }),
    ).toThrow();
  });
  it("requires certificate-verified TLS transport policy and disables external resources", () => {
    const smtp = parseEmailConfig({
      ...localEnv,
      NODE_ENV: "production",
      EMAIL_MODE: "smtp",
      SMTP_HOST: "smtp.example.invalid",
      SMTP_PORT: "587",
    });
    if (smtp.mode === "disabled") throw new Error("Expected SMTP");
    expect(smtpOptions(smtp)).toMatchObject({
      secure: false,
      requireTLS: true,
      ignoreTLS: false,
      tls: { rejectUnauthorized: true },
      disableFileAccess: true,
      disableUrlAccess: true,
    });
    expect(smtpOptions({ ...smtp, security: "tls" })).toMatchObject({
      secure: true,
      requireTLS: false,
    });
  });
  it("rejects recipient injection, unsupported locale and extra personal fields", () => {
    const input = {
      kind: "CONTACT_ACKNOWLEDGMENT",
      locale: "en",
      notificationId: id,
      recipient: "visitor@example.invalid",
    };
    expect(emailNotificationSchema.safeParse(input).success).toBe(true);
    for (const recipient of [
      "a@example.invalid,b@example.invalid",
      "a@example.invalid\r\nBcc:b@example.invalid",
      "Visitor <a@example.invalid>",
    ]) {
      expect(emailNotificationSchema.safeParse({ ...input, recipient }).success).toBe(false);
    }
    expect(emailNotificationSchema.safeParse({ ...input, locale: "de" }).success).toBe(false);
    expect(emailNotificationSchema.safeParse({ ...input, message: "private" }).success).toBe(false);
    expect(
      emailNotificationSchema.safeParse({ ...input, kind: "CONTACT_ADMIN_NOTIFICATION" }).success,
    ).toBe(false);
  });
  it("renders all eight localized text and HTML variants without external resources", () => {
    for (const kind of kinds) {
      const en = renderEmail(kind, "en");
      const tr = renderEmail(kind, "tr");
      expect(en.subject).not.toEqual(tr.subject);
      for (const [locale, output] of [
        ["en", en],
        ["tr", tr],
      ] as const) {
        expect(output.text.length).toBeGreaterThan(20);
        expect(output.html).toContain(`lang="${locale}"`);
        expect(output.html).not.toMatch(/https?:|<img|<script/i);
      }
    }
  });
  it("uses configured admin recipients and no attachments or candidate data", () => {
    const message = buildEmailMessage(local(), {
      kind: "CONTACT_ADMIN_NOTIFICATION",
      locale: "en",
      notificationId: id,
    });
    expect(message.to).toBe("contact@example.invalid");
    expect(message).not.toHaveProperty("attachments");
    expect(
      buildEmailMessage(local(), {
        kind: "APPLICATION_ADMIN_NOTIFICATION",
        locale: "tr",
        notificationId: id,
      }).to,
    ).toBe("career@example.invalid");
  });
  it("uses stable message IDs and the single validated acknowledgment recipient", () => {
    const input = {
      kind: "APPLICATION_ACKNOWLEDGMENT",
      locale: "tr",
      notificationId: id,
      recipient: "visitor@example.invalid",
    };
    const first = buildEmailMessage(local(), input);
    expect(first.to).toBe(input.recipient);
    expect(first.messageId).toBe(`<${id}@example.invalid>`);
    expect(buildEmailMessage(local(), input)).toEqual(first);
    expect(() => buildEmailMessage(local(), { ...input, cvBase64: "private" })).toThrow(
      "EMAIL_INVALID_NOTIFICATION",
    );
  });
});
