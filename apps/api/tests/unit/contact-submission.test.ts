import { describe, expect, it, vi } from "vitest";
import {
  contactSubmissionResponseSchema,
  type CreateContactSubmissionInput,
} from "@corporate-web/contracts";
import { ContactSubmissionService } from "../../src/modules/contact/contact-submission.service.js";
import { envSchema } from "../../src/config/env.schema.js";

const allow = async () => {};
const version = "contact-test-v1";
const input = {
  fullName: " Test Person ",
  email: "test@example.invalid",
  locale: "en",
  subject: " Test subject ",
  message: "Example inquiry",
  privacyNoticeVersion: version,
  privacyNoticeAcknowledged: true,
};
function setup(noticeVersion: string | undefined = version) {
  const create = vi.fn(async (_input: CreateContactSubmissionInput, _at: Date) => {});
  return { create, service: new ContactSubmissionService({ create }, noticeVersion) };
}

describe("Public contact submission", () => {
  it("normalizes input, records server time and returns a minimal acknowledgment", async () => {
    const { create, service } = setup();
    const start = Date.now();
    expect(await service.submit(input, allow)).toEqual({ accepted: true });
    expect(create).toHaveBeenCalledExactlyOnceWith(
      { ...input, fullName: "Test Person", subject: "Test subject", phone: null },
      expect.any(Date),
    );
    // The writer receives a server-generated date, not one supplied by the client.
    const acknowledgedAt = create.mock.calls[0]?.[1];
    expect(acknowledgedAt?.getTime()).toBeGreaterThanOrEqual(start);
    expect(acknowledgedAt?.getTime()).toBeLessThanOrEqual(Date.now());
  });
  it("rejects stale notice versions without writing", async () => {
    const { create, service } = setup();
    await expect(
      service.submit({ ...input, privacyNoticeVersion: "old" }, allow),
    ).rejects.toMatchObject({ statusCode: 409, code: "CONTACT_NOTICE_VERSION_CONFLICT" });
    expect(create).not.toHaveBeenCalled();
  });
  it("fails closed when no notice is configured", async () => {
    const create = vi.fn(async (_input: CreateContactSubmissionInput, _at: Date) => {});
    const service = new ContactSubmissionService({ create }, undefined);
    await expect(service.submit(input, allow)).rejects.toMatchObject({
      statusCode: 503,
      code: "CONTACT_UNAVAILABLE",
    });
    expect(create).not.toHaveBeenCalled();
  });
  it("rejects missing acknowledgment and server-owned fields", async () => {
    const { create, service } = setup();
    for (const body of [
      { ...input, privacyNoticeAcknowledged: false },
      { ...input, status: "RESOLVED" },
      { ...input, privacyAcknowledgedAt: "2020-01-01" },
    ]) {
      await expect(service.submit(body, allow)).rejects.toMatchObject({ name: "ZodError" });
    }
    expect(create).not.toHaveBeenCalled();
  });
  it("does not return success or retry on a failed write", async () => {
    const { create, service } = setup();
    create.mockRejectedValueOnce(new Error("Database unavailable"));
    await expect(service.submit(input, allow)).rejects.toThrow("Database unavailable");
    expect(create).toHaveBeenCalledTimes(1);
  });
  it("rejects PII and internal fields in the response contract", () => {
    expect(
      contactSubmissionResponseSchema.safeParse({ success: true, data: { accepted: true } })
        .success,
    ).toBe(true);
    expect(
      contactSubmissionResponseSchema.safeParse({
        success: true,
        data: { accepted: true, email: input.email },
      }).success,
    ).toBe(false);
    expect(
      contactSubmissionResponseSchema.safeParse({ success: true, data: { accepted: false } })
        .success,
    ).toBe(false);
  });
  it("validates optional server notice configuration", () => {
    const base = {
      AUTH_JWT_SECRET: "ab".repeat(32),
      AUTH_CSRF_SECRET: "cd".repeat(32),
      DATABASE_URL: "postgresql://test:test@127.0.0.1:5435/corporate_web_test",
      REDIS_URL: "redis://127.0.0.1:6382",
    };
    expect(envSchema.parse(base).CONTACT_PRIVACY_NOTICE_VERSION).toBeUndefined();
    expect(
      envSchema.parse({ ...base, CONTACT_PRIVACY_NOTICE_VERSION: version })
        .CONTACT_PRIVACY_NOTICE_VERSION,
    ).toBe(version);
    expect(
      envSchema.safeParse({ ...base, CONTACT_PRIVACY_NOTICE_VERSION: "bad version" }).success,
    ).toBe(false);
  });
});
