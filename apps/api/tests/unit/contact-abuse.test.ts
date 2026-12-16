import { describe, expect, it, vi } from "vitest";
import {
  publicContactSubmissionSchema,
  type CreateContactSubmissionInput,
} from "@corporate-web/contracts";
import {
  contactAbuseKeys,
  parseContactAbuseDecision,
} from "../../src/modules/contact/contact-abuse.js";
import { ContactSubmissionService } from "../../src/modules/contact/contact-submission.service.js";

const input: CreateContactSubmissionInput = {
  fullName: "Test Visitor",
  email: "test@example.invalid",
  phone: null,
  subject: "Test subject",
  message: "Sample inquiry",
  locale: "en",
  privacyNoticeVersion: "contact-test-v1",
  privacyNoticeAcknowledged: true,
};
const secret = "ab".repeat(32);
function setup() {
  const create = vi.fn(async () => {});
  const guard = vi.fn(async () => {});
  const service = new ContactSubmissionService({ create }, input.privacyNoticeVersion);
  return { create, guard, service };
}
describe("Contact abuse protection", () => {
  it("accepts omitted and empty honeypots but rejects nonempty, non-string and unknown fields", () => {
    for (const body of [input, { ...input, website: "" }])
      expect(publicContactSubmissionSchema.safeParse(body).success).toBe(true);
    for (const body of [
      { ...input, website: " " },
      { ...input, website: "https://example.invalid" },
      { ...input, website: null },
      { ...input, status: "NEW" },
    ])
      expect(publicContactSubmissionSchema.safeParse(body).success).toBe(false);
  });
  it("normalizes duplicate identity without altering original content", () => {
    const keys = contactAbuseKeys(secret, input);
    expect(
      contactAbuseKeys(secret, {
        ...input,
        email: input.email.toUpperCase(),
        message: " Sample\r\n inquiry ",
      }),
    ).toEqual(keys);
    expect(contactAbuseKeys(secret, { ...input, message: "Different inquiry" })[0]).not.toBe(
      keys[0],
    );
    expect(contactAbuseKeys(secret, { ...input, message: "Different inquiry" })[1]).toBe(keys[1]);
  });
  it("keeps email, names and text out of keys and separates secrets/scopes", () => {
    const keys = contactAbuseKeys(secret, input);
    expect(new Set(keys).size).toBe(3);
    expect(keys.join(" ")).not.toContain(input.email);
    expect(keys.join(" ")).not.toContain(input.message);
    expect(contactAbuseKeys("cd".repeat(32), input)).not.toEqual(keys);
    expect(contactAbuseKeys(secret, { ...input, email: "other@example.invalid" })[2]).toBe(keys[2]);
  });
  it("validates Lua replies and fails closed for malformed replies", () => {
    expect(parseContactAbuseDecision([0, 0])).toEqual({ kind: "allowed" });
    expect(parseContactAbuseDecision([1, 600])).toEqual({ kind: "duplicate", retryAfter: 600 });
    expect(parseContactAbuseDecision([2, 900])).toEqual({ kind: "limited", retryAfter: 900 });
    for (const reply of [null, [3, 1], [1, 0], [2, 901], [0, 1], [2, "10"]])
      expect(() => parseContactAbuseDecision(reply)).toThrow();
  });
  it("rejects invalid inputs before abuse reservation or writes", async () => {
    const { service, guard, create } = setup();
    for (const body of [
      { ...input, website: "bot" },
      { ...input, privacyNoticeVersion: "old" },
    ])
      await expect(service.submit(body, guard)).rejects.toBeDefined();
    expect(guard).not.toHaveBeenCalled();
    expect(create).not.toHaveBeenCalled();
  });
  it("strips honeypot from the guard and repository input", async () => {
    const { service, guard, create } = setup();
    expect(await service.submit({ ...input, website: "" }, guard)).toEqual({ accepted: true });
    expect(guard).toHaveBeenCalledWith(input);
    expect(create).toHaveBeenCalledWith(input, expect.any(Date));
    expect(guard.mock.invocationCallOrder[0]).toBeLessThan(create.mock.invocationCallOrder[0]!);
  });
  it("does not write when the abuse guard fails", async () => {
    const { service, guard, create } = setup();
    guard.mockRejectedValueOnce(new Error("Unavailable"));
    await expect(service.submit(input, guard)).rejects.toThrow("Unavailable");
    expect(create).not.toHaveBeenCalled();
  });
});
