import { describe, expect, it } from "vitest";

import { authEnvSchema } from "../../src/config/auth.schema.js";

const validEnv = {
  AUTH_JWT_SECRET: "ab".repeat(32),
  AUTH_CSRF_SECRET: "cd".repeat(32),
};

describe("Authentication environment", () => {
  it("provides default token lifetimes", () => {
    const result = authEnvSchema.parse(validEnv);

    expect(result.AUTH_ACCESS_TOKEN_TTL_SECONDS).toBe(900);

    expect(result.AUTH_SESSION_TTL_SECONDS).toBe(604800);
  });

  it.each([undefined, "", "short-secret", "a".repeat(63), "a".repeat(65), "z".repeat(64)])(
    "rejects invalid signing key case %#",
    (secret) => {
      expect(
        authEnvSchema.safeParse({
          ...validEnv,
          AUTH_JWT_SECRET: secret,
        }).success,
      ).toBe(false);
    },
  );

  it.each(["0", "59", "901", "1.5", "invalid"])("rejects invalid access token TTL: %s", (ttl) => {
    expect(
      authEnvSchema.safeParse({
        ...validEnv,
        AUTH_ACCESS_TOKEN_TTL_SECONDS: ttl,
      }).success,
    ).toBe(false);
  });

  it.each(["0", "3599", "604801", "invalid"])("rejects invalid session TTL: %s", (ttl) => {
    expect(
      authEnvSchema.safeParse({
        ...validEnv,
        AUTH_SESSION_TTL_SECONDS: ttl,
      }).success,
    ).toBe(false);
  });
});

it("rejects invalid CSRF signing keys", () => {
  for (const secret of [undefined, "", "not-hex", "a".repeat(63)]) {
    expect(authEnvSchema.safeParse({ ...validEnv, AUTH_CSRF_SECRET: secret }).success).toBe(false);
  }
});
