import nodemailer from "nodemailer";
import type { EmailConfig, EnabledEmailConfig } from "../../config/email.schema.js";
import { emailNotificationSchema, renderEmail } from "./email-templates.js";

export class EmailDeliveryError extends Error {
  constructor(
    readonly code:
      | "EMAIL_DISABLED"
      | "EMAIL_INVALID_NOTIFICATION"
      | "EMAIL_SMTP_UNCONFIRMED"
      | "EMAIL_SMTP_RETRYABLE"
      | "EMAIL_SMTP_REJECTED",
  ) {
    super(code);
    this.name = "EmailDeliveryError";
  }
}

// Retry only a narrowly classified, explicit non-acceptance. A disconnected socket or
// timeout after DATA is ambiguous; don't infer non-delivery from a generic network error.
export function classifySmtpError(error: unknown): EmailDeliveryError {
  if (error instanceof EmailDeliveryError) return error;
  if (typeof error === "object" && error !== null) {
    const value = error as {
      code?: unknown;
      command?: unknown;
      responseCode?: unknown;
      errno?: unknown;
      syscall?: unknown;
    };
    if (value.code === "EDNS" && value.command === "CONN")
      return new EmailDeliveryError("EMAIL_SMTP_RETRYABLE");
    // Require explicit connect-stage refusal evidence, not ECONNECTION alone.
    if (
      value.command === "CONN" &&
      value.syscall === "connect" &&
      (value.code === "ECONNREFUSED" || value.errno === "ECONNREFUSED")
    )
      return new EmailDeliveryError("EMAIL_SMTP_RETRYABLE");
    if (
      (value.code === "EENVELOPE" || value.code === "EMESSAGE") &&
      (value.command === "MAIL FROM" || value.command === "RCPT TO" || value.command === "DATA") &&
      typeof value.responseCode === "number" &&
      Number.isInteger(value.responseCode)
    ) {
      if (value.responseCode >= 400 && value.responseCode <= 499)
        return new EmailDeliveryError("EMAIL_SMTP_RETRYABLE");
      if (value.responseCode >= 500 && value.responseCode <= 599)
        return new EmailDeliveryError("EMAIL_SMTP_REJECTED");
    }
  }
  return new EmailDeliveryError("EMAIL_SMTP_UNCONFIRMED");
}

export function smtpOptions(config: EnabledEmailConfig) {
  return {
    host: config.host,
    port: config.port,
    secure: config.security === "tls",
    requireTLS: config.security === "starttls",
    ignoreTLS: config.security === "local",
    ...(config.auth ? { auth: config.auth } : {}),
    tls: { rejectUnauthorized: true, minVersion: "TLSv1.2" as const },
    connectionTimeout: 10000,
    greetingTimeout: 10000,
    socketTimeout: 20000,
    logger: false as const,
    debug: false,
    disableFileAccess: true,
    disableUrlAccess: true,
  };
}

export function buildEmailMessage(config: EnabledEmailConfig, input: unknown) {
  const parsed = emailNotificationSchema.safeParse(input);
  if (!parsed.success) throw new EmailDeliveryError("EMAIL_INVALID_NOTIFICATION");
  const notification = parsed.data;
  const to =
    "recipient" in notification
      ? notification.recipient
      : notification.kind === "CONTACT_ADMIN_NOTIFICATION"
        ? config.contactAdminTo
        : config.careerAdminTo;
  const messageId = `<${notification.notificationId}@${config.from.split("@").at(-1)}>`;
  return {
    from: config.from,
    to,
    messageId,
    ...renderEmail(notification.kind, notification.locale),
    disableFileAccess: true,
    disableUrlAccess: true,
  };
}

export class EmailDelivery {
  constructor(private readonly config: EmailConfig) {}

  async send(input: unknown): Promise<{ messageId: string }> {
    if (this.config.mode === "disabled") throw new EmailDeliveryError("EMAIL_DISABLED");
    const message = buildEmailMessage(this.config, input);
    const transport = nodemailer.createTransport(smtpOptions(this.config));
    try {
      const result = await transport.sendMail(message);
      // An SMTP server accepting the envelope is not a guarantee of inbox delivery.
      if (result.accepted.length !== 1 || result.rejected.length !== 0) {
        throw new EmailDeliveryError("EMAIL_SMTP_UNCONFIRMED");
      }
      return { messageId: message.messageId };
    } catch (error) {
      // SMTP replies and exceptions can include recipient addresses and credentials.
      // Only expose an allowlisted classification, never the raw SMTP error.
      throw classifySmtpError(error);
    } finally {
      transport.close();
    }
  }
}
