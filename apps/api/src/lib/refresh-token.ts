import { createHash, randomBytes } from "node:crypto";

import { authConfig } from "../config/auth.js";

const REFRESH_TOKEN_BYTES = 32;
const REFRESH_TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/;

export interface GeneratedRefreshToken {
  token: string;
  tokenHash: string;
}

export function isRefreshToken(value: unknown): value is string {
  if (typeof value !== "string" || !REFRESH_TOKEN_PATTERN.test(value)) {
    return false;
  }

  const decoded = Buffer.from(value, "base64url");

  return decoded.length === REFRESH_TOKEN_BYTES && decoded.toString("base64url") === value;
}

export function hashRefreshToken(token: string): string {
  if (!isRefreshToken(token)) {
    throw new Error("Invalid refresh token format");
  }

  return createHash("sha256").update(token, "utf8").digest("hex");
}

export function generateRefreshToken(): GeneratedRefreshToken {
  const token = randomBytes(REFRESH_TOKEN_BYTES).toString("base64url");

  return {
    token,
    tokenHash: hashRefreshToken(token),
  };
}

export function getSessionExpiresAt(now = new Date()): Date {
  return new Date(now.getTime() + authConfig.sessionTtlSeconds * 1000);
}
