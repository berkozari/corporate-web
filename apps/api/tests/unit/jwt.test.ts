import { randomBytes, randomUUID } from "node:crypto";

import { decodeJwt, SignJWT, type JWTPayload } from "jose";
import { describe, expect, it } from "vitest";

import { authConfig } from "../../src/config/auth.js";
import { env } from "../../src/config/env.js";

import { signAccessToken, verifyAccessToken } from "../../src/lib/jwt.js";

function tokenInput() {
  return {
    userId: randomUUID(),
    sessionId: randomUUID(),
    sessionExpiresAt: new Date(Date.now() + 3600000),
  };
}

function signFixture(
  overrides: JWTPayload = {},
  type: string = authConfig.tokenType,
  key = Buffer.from(env.AUTH_JWT_SECRET, "hex"),
) {
  const now = Math.floor(Date.now() / 1000);

  return new SignJWT({
    sub: randomUUID(),
    sid: randomUUID(),
    jti: randomUUID(),
    iss: authConfig.issuer,
    aud: authConfig.audience,
    iat: now,
    exp: now + 300,
    tokenUse: "access",
    ...overrides,
  })
    .setProtectedHeader({
      alg: "HS256",
      typ: type,
    })
    .sign(key);
}

describe("Access token security", () => {
  it("signs and verifies an access token", async () => {
    const input = tokenInput();

    const issued = await signAccessToken(input);
    const verified = await verifyAccessToken(issued.token);

    expect(verified?.userId).toBe(input.userId);
    expect(verified?.sessionId).toBe(input.sessionId);
    expect(issued.expiresIn).toBe(authConfig.accessTokenTtlSeconds);
  });

  it("generates unique token identifiers", async () => {
    const input = tokenInput();

    const first = await signAccessToken(input);
    const second = await signAccessToken(input);

    expect(decodeJwt(first.token).jti).not.toBe(decodeJwt(second.token).jti);
  });

  it("does not expose sensitive user attributes", async () => {
    const issued = await signAccessToken(tokenInput());

    const payload = decodeJwt(issued.token);

    expect(payload).not.toHaveProperty("email");
    expect(payload).not.toHaveProperty("passwordHash");
    expect(payload).not.toHaveProperty("refreshToken");
    expect(payload).not.toHaveProperty("role");
  });

  it("caps token expiration at session expiration", async () => {
    const input = {
      ...tokenInput(),
      sessionExpiresAt: new Date(Date.now() + 30000),
    };

    const issued = await signAccessToken(input);

    expect(decodeJwt(issued.token).exp).toBe(Math.floor(input.sessionExpiresAt.getTime() / 1000));

    expect(issued.expiresIn).toBeLessThanOrEqual(30);
  });

  it("rejects signing for an expired session", async () => {
    await expect(
      signAccessToken({
        ...tokenInput(),
        sessionExpiresAt: new Date(Date.now() - 1000),
      }),
    ).rejects.toThrow("Session has expired");
  });

  it("rejects malformed tokens", async () => {
    await expect(verifyAccessToken("invalid-token")).resolves.toBeNull();
  });

  it("rejects invalid signatures", async () => {
    const token = await signFixture({}, authConfig.tokenType, randomBytes(32));

    await expect(verifyAccessToken(token)).resolves.toBeNull();
  });

  it("rejects invalid token types", async () => {
    const token = await signFixture({}, "JWT");

    await expect(verifyAccessToken(token)).resolves.toBeNull();
  });

  it("rejects expired tokens", async () => {
    const token = await signFixture({
      exp: Math.floor(Date.now() / 1000) - 1,
    });

    await expect(verifyAccessToken(token)).resolves.toBeNull();
  });

  it.each([
    { iss: "invalid-issuer" },
    { aud: "invalid-audience" },
    { sid: "invalid-session-id" },
    { sub: "invalid-user-id" },
    { jti: undefined },
    { tokenUse: "refresh" },
  ])("rejects invalid claims case %#", async (claims) => {
    const token = await signFixture(claims);

    await expect(verifyAccessToken(token)).resolves.toBeNull();
  });

  it("rejects future issuance timestamps", async () => {
    const now = Math.floor(Date.now() / 1000);

    const token = await signFixture({
      iat: now + 60,
      exp: now + 360,
    });

    await expect(verifyAccessToken(token)).resolves.toBeNull();
  });

  it("rejects a different signing algorithm", async () => {
    const now = Math.floor(Date.now() / 1000);

    const token = await new SignJWT({
      sub: randomUUID(),
      sid: randomUUID(),
      jti: randomUUID(),
      tokenUse: "access",
    })
      .setProtectedHeader({
        alg: "HS384",
        typ: authConfig.tokenType,
      })
      .setIssuer(authConfig.issuer)
      .setAudience(authConfig.audience)
      .setIssuedAt(now)
      .setExpirationTime(now + 300)
      .sign(randomBytes(48));

    await expect(verifyAccessToken(token)).resolves.toBeNull();
  });
});
