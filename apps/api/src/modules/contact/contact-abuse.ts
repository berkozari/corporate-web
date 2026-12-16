import { createHmac } from "node:crypto";
import { Redis } from "ioredis";
import type { CreateContactSubmissionInput } from "@corporate-web/contracts";
import { AppError } from "../../utils/app-error.js";

export type ContactAbuseDecision =
  { kind: "allowed" } | { kind: "duplicate" | "limited"; retryAfter: number };

const prefix = "corporate-web:contact:abuse:v1:{contact}";
const windowSeconds = 900;
const duplicateSeconds = 600;
const emailLimit = 5;
const globalLimit = 300;

// All three keys share a hash tag. Atomic check + reservation; no personal data stored.
export const contactAbuseScript = `
local function ttl(key, fallback)
  local t = redis.call('TTL', key)
  if t < 0 then
    redis.call('EXPIRE', key, fallback)
    return fallback
  end
  return math.max(1, t)
end
if redis.call('EXISTS', KEYS[1]) == 1 then
  return {1, ttl(KEYS[1], ARGV[2])}
end
local email = tonumber(redis.call('GET', KEYS[2]) or '0')
local global = tonumber(redis.call('GET', KEYS[3]) or '0')
if email >= tonumber(ARGV[3]) then
  return {2, ttl(KEYS[2], ARGV[1])}
end
if global >= tonumber(ARGV[4]) then
  return {2, ttl(KEYS[3], ARGV[1])}
end
for i = 2, 3 do
  local n = redis.call('INCR', KEYS[i])
  if n == 1 or redis.call('TTL', KEYS[i]) < 0 then
    redis.call('EXPIRE', KEYS[i], ARGV[1])
  end
end
redis.call('SET', KEYS[1], '1', 'EX', ARGV[2])
return {0, 0}
`;

function digest(secret: string, value: unknown): string {
  return createHmac("sha256", Buffer.from(secret, "hex"))
    .update(JSON.stringify(value))
    .digest("hex");
}

// Preserve stored values; normalize only the abuse identity. No fuzzy matching.
export function contactAbuseKeys(
  secret: string,
  input: CreateContactSubmissionInput,
): [string, string, string] {
  const email = input.email.trim().toLowerCase();
  const normalize = (value: string) => value.normalize("NFC").replace(/\s+/gu, " ").trim();
  const fingerprint = [
    email,
    normalize(input.fullName),
    normalize(input.phone ?? ""),
    normalize(input.subject),
    normalize(input.message),
    input.locale,
    input.privacyNoticeVersion,
  ];
  return [
    `${prefix}:duplicate:${digest(secret, ["duplicate", ...fingerprint])}`,
    `${prefix}:email:${digest(secret, ["email", email])}`,
    `${prefix}:global:${digest(secret, ["global"])}`,
  ];
}

export function parseContactAbuseDecision(result: unknown): ContactAbuseDecision {
  if (Array.isArray(result) && result.length === 2) {
    const [code, seconds]: unknown[] = result;
    if (code === 0 && seconds === 0) return { kind: "allowed" };
    if (
      (code === 1 || code === 2) &&
      typeof seconds === "number" &&
      Number.isInteger(seconds) &&
      seconds > 0 &&
      seconds <= windowSeconds
    ) {
      return { kind: code === 1 ? "duplicate" : "limited", retryAfter: seconds };
    }
  }
  throw new AppError("Service temporarily unavailable", 503, "SERVICE_UNAVAILABLE");
}

export function createContactAbuseGuard(redisUrl: string, secret: string) {
  return async (input: CreateContactSubmissionInput): Promise<ContactAbuseDecision> => {
    const redis = new Redis(redisUrl, {
      lazyConnect: true,
      enableOfflineQueue: false,
      enableReadyCheck: false,
      connectTimeout: 750,
      commandTimeout: 750,
      maxRetriesPerRequest: 0,
      retryStrategy: () => null,
    });
    redis.on("error", () => {
      /* handled by connect/eval */
    });
    try {
      await redis.connect();
      const keys = contactAbuseKeys(secret, input);
      return parseContactAbuseDecision(
        await redis.eval(
          contactAbuseScript,
          keys.length,
          ...keys,
          windowSeconds,
          duplicateSeconds,
          emailLimit,
          globalLimit,
        ),
      );
    } catch {
      throw new AppError("Service temporarily unavailable", 503, "SERVICE_UNAVAILABLE");
    } finally {
      redis.disconnect();
    }
  };
}
