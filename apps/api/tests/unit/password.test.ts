import { describe, expect, it } from "vitest";

import { hashPassword, verifyPassword } from "../../src/lib/password.js";

import { emailSchema, passwordSchema } from "../../src/schemas/credentials.schema.js";

const password = "verification-only-password";

describe("Password security", () => {
  it("generates an Argon2id hash with configured parameters", async () => {
    const hash = await hashPassword(password);

    expect(hash).toMatch(/^\$argon2id\$v=19\$m=19456,t=2,p=1\$/);

    expect(hash).not.toContain(password);
  });

  it("verifies the correct password", async () => {
    const hash = await hashPassword(password);

    await expect(verifyPassword(password, hash)).resolves.toBe(true);
  });

  it("rejects an incorrect password", async () => {
    const hash = await hashPassword(password);

    await expect(verifyPassword("incorrect-password", hash)).resolves.toBe(false);
  });

  it("generates different hashes for the same password", async () => {
    const first = await hashPassword(password);
    const second = await hashPassword(password);

    expect(first).not.toBe(second);
  });

  it("preserves password whitespace", async () => {
    const original = ` ${password} `;
    const hash = await hashPassword(original);

    await expect(verifyPassword(original, hash)).resolves.toBe(true);

    await expect(verifyPassword(original.trim(), hash)).resolves.toBe(false);
  });

  it("enforces Unicode-aware password length limits", () => {
    expect(passwordSchema.safeParse("a".repeat(9)).success).toBe(false);

    expect(passwordSchema.safeParse("a".repeat(10)).success).toBe(true);

    expect(passwordSchema.safeParse("a".repeat(128)).success).toBe(true);

    expect(passwordSchema.safeParse("a".repeat(129)).success).toBe(false);

    expect(passwordSchema.safeParse("🔐".repeat(9)).success).toBe(false);

    expect(passwordSchema.safeParse("🔐".repeat(10)).success).toBe(true);

    expect(passwordSchema.safeParse("🔐".repeat(128)).success).toBe(true);

    expect(passwordSchema.safeParse("🔐".repeat(129)).success).toBe(false);
  });

  it("rejects invalid hash formats", async () => {
    await expect(verifyPassword(password, "invalid-hash")).resolves.toBe(false);
  });

  it("normalizes email addresses", () => {
    expect(emailSchema.parse(" ADMIN@EXAMPLE.COM ")).toBe("admin@example.com");

    expect(emailSchema.safeParse("invalid-email").success).toBe(false);
  });
});
