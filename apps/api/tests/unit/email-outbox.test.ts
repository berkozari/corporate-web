import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { classifySmtpError } from "../../src/modules/email/email-delivery.js";
import {
  emailJobId,
  emailJobSchema,
  emailRetryDelay,
  notificationKinds,
  readEmailOutboxPolicy,
} from "../../src/modules/email/email-outbox-policy.js";

describe("email outbox policy", () => {
  it("disables outbox and acknowledgments by default", () => {
    expect(readEmailOutboxPolicy({})).toEqual({ enabled: false, acknowledgments: false });
    expect(notificationKinds("contact", readEmailOutboxPolicy({}))).toEqual([]);
    expect(() => readEmailOutboxPolicy({ EMAIL_OUTBOX_ENABLED: "yes" })).toThrow();
  });
  it("requires independent opt-in for unverified recipient acknowledgments", () => {
    expect(notificationKinds("contact", { enabled: true, acknowledgments: false })).toEqual([
      "CONTACT_ADMIN_NOTIFICATION",
    ]);
    expect(notificationKinds("application", { enabled: true, acknowledgments: true })).toEqual([
      "APPLICATION_ADMIN_NOTIFICATION",
      "APPLICATION_ACKNOWLEDGMENT",
    ]);
    expect(notificationKinds("application", { enabled: false, acknowledgments: true })).toEqual([]);
  });
  it("uses a strict ID-only payload and generation-specific queue job ID", () => {
    const id = randomUUID();
    expect(emailJobId({ id, generation: 0 })).toBe(`email-${id}-0`);
    expect(emailJobId({ id, generation: 1 })).not.toEqual(emailJobId({ id, generation: 0 }));
    expect(
      emailJobSchema.safeParse({ id, generation: 0, recipient: "private@example.invalid" }).success,
    ).toBe(false);
    expect(emailJobSchema.safeParse({ id, generation: -1 }).success).toBe(false);
  });
  it("uses bounded exponential backoff", () => {
    expect([1, 2, 3, 4].map(emailRetryDelay)).toEqual([30000, 60000, 120000, 240000]);
    expect(() => emailRetryDelay(5)).toThrow();
    expect(() => emailRetryDelay(0)).toThrow();
  });
  it("retries explicit transient non-acceptance, not arbitrary network errors", () => {
    expect(
      classifySmtpError({ code: "EENVELOPE", command: "RCPT TO", responseCode: 450 }).code,
    ).toBe("EMAIL_SMTP_RETRYABLE");
    expect(classifySmtpError({ code: "EMESSAGE", command: "DATA", responseCode: 451 }).code).toBe(
      "EMAIL_SMTP_RETRYABLE",
    );
    expect(classifySmtpError({ code: "EDNS", command: "CONN" }).code).toBe("EMAIL_SMTP_RETRYABLE");
    expect(
      classifySmtpError({
        code: "ESOCKET",
        command: "CONN",
        syscall: "connect",
        errno: "ECONNREFUSED",
      }).code,
    ).toBe("EMAIL_SMTP_RETRYABLE");
  });
  it("distinguishes permanent explicit rejection", () => {
    expect(
      classifySmtpError({ code: "EENVELOPE", command: "RCPT TO", responseCode: 550 }).code,
    ).toBe("EMAIL_SMTP_REJECTED");
  });
  it("does not classify timeout, connection loss or malformed errors as safe retry", () => {
    for (const error of [
      new Error("private@example.invalid"),
      { code: "ETIMEDOUT", command: "DATA" },
      { code: "ECONNECTION", command: "CONN" },
      { responseCode: 450 },
      null,
    ]) {
      const result = classifySmtpError(error);
      expect(result.code).toBe("EMAIL_SMTP_UNCONFIRMED");
      expect(result.message).not.toContain("private@example.invalid");
    }
  });
});
