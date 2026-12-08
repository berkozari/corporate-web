import { createHash } from "node:crypto";

import { describe, expect, it } from "vitest";

import { authConfig } from "../../src/config/auth.js";

import {
  generateRefreshToken,
  getSessionExpiresAt,
  hashRefreshToken,
  isRefreshToken,
} from "../../src/lib/refresh-token.js";

describe("Refresh token security", () => {
  it("generates a canonical 256-bit opaque token", () => {
    const { token } = generateRefreshToken();

    expect(token).toHaveLength(43);
    expect(isRefreshToken(token)).toBe(true);
    expect(Buffer.from(token, "base64url")).toHaveLength(32);
  });

  it("generates a SHA-256 token hash", () => {
    const { token, tokenHash } = generateRefreshToken();

    expect(tokenHash).toMatch(/^[a-f0-9]{64}$/);

    expect(tokenHash).toBe(createHash("sha256").update(token).digest("hex"));

    expect(tokenHash).not.toBe(token);
  });

  it("generates independent random tokens", () => {
    const first = generateRefreshToken();
    const second = generateRefreshToken();

    expect(first.token).not.toBe(second.token);
    expect(first.tokenHash).not.toBe(second.tokenHash);
  });

  it("produces deterministic hashes", () => {
    const { token, tokenHash } = generateRefreshToken();

    expect(hashRefreshToken(token)).toBe(tokenHash);
  });

  it.each(["", null, undefined, 123, "a".repeat(42), "a".repeat(44), "!".repeat(43)])(
    "rejects invalid token case %#",
    (value) => {
      expect(isRefreshToken(value)).toBe(false);
    },
  );

  it("rejects hashing invalid tokens", () => {
    expect(() => hashRefreshToken("invalid")).toThrow("Invalid refresh token format");
  });

  it("calculates absolute session expiration", () => {
    const now = new Date("2026-01-01T00:00:00.000Z");

    expect(getSessionExpiresAt(now).getTime()).toBe(
      now.getTime() + authConfig.sessionTtlSeconds * 1000,
    );
  });
});
