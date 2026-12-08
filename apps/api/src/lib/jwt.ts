import { randomUUID } from "node:crypto";

import { errors, jwtVerify, SignJWT } from "jose";
import { z } from "zod";

import { authConfig } from "../config/auth.js";
import { env } from "../config/env.js";

const signingKey = Buffer.from(env.AUTH_JWT_SECRET, "hex");

const identitySchema = z.object({
  userId: z.uuid(),
  sessionId: z.uuid(),
});

const claimsSchema = z.object({
  sub: z.uuid(),
  sid: z.uuid(),
  jti: z.uuid(),
  iat: z.number().int().nonnegative(),
  exp: z.number().int().positive(),
  tokenUse: z.literal("access"),
});

export interface AccessTokenInput {
  userId: string;
  sessionId: string;
  sessionExpiresAt: Date;
}

export interface AccessTokenClaims {
  userId: string;
  sessionId: string;
  tokenId: string;
  issuedAt: number;
  expiresAt: number;
}

export interface IssuedAccessToken {
  token: string;
  expiresIn: number;
}

export async function signAccessToken(input: AccessTokenInput): Promise<IssuedAccessToken> {
  const identity = identitySchema.parse({
    userId: input.userId,
    sessionId: input.sessionId,
  });

  const issuedAt = Math.floor(Date.now() / 1000);

  const sessionExpiration = Math.floor(input.sessionExpiresAt.getTime() / 1000);

  const expiresAt = Math.min(issuedAt + authConfig.accessTokenTtlSeconds, sessionExpiration);

  if (!Number.isFinite(expiresAt) || expiresAt <= issuedAt) {
    throw new Error("Session has expired");
  }

  const token = await new SignJWT({
    sid: identity.sessionId,
    tokenUse: "access",
  })
    .setProtectedHeader({
      alg: authConfig.algorithm,
      typ: authConfig.tokenType,
    })
    .setIssuer(authConfig.issuer)
    .setAudience(authConfig.audience)
    .setSubject(identity.userId)
    .setJti(randomUUID())
    .setIssuedAt(issuedAt)
    .setExpirationTime(expiresAt)
    .sign(signingKey);

  return {
    token,
    expiresIn: expiresAt - issuedAt,
  };
}

export async function verifyAccessToken(token: string): Promise<AccessTokenClaims | null> {
  if (!token || token.length > 2048) {
    return null;
  }

  try {
    const { payload } = await jwtVerify(token, signingKey, {
      algorithms: [authConfig.algorithm],
      issuer: authConfig.issuer,
      audience: authConfig.audience,
      typ: authConfig.tokenType,
      maxTokenAge: authConfig.accessTokenTtlSeconds,
      requiredClaims: ["sub", "sid", "jti", "iat", "exp", "tokenUse"],
    });

    const result = claimsSchema.safeParse(payload);

    if (!result.success) {
      return null;
    }

    const claims = result.data;
    const now = Math.floor(Date.now() / 1000);

    if (
      payload.aud !== authConfig.audience ||
      claims.iat > now ||
      claims.exp <= claims.iat ||
      claims.exp - claims.iat > authConfig.accessTokenTtlSeconds
    ) {
      return null;
    }

    return {
      userId: claims.sub,
      sessionId: claims.sid,
      tokenId: claims.jti,
      issuedAt: claims.iat,
      expiresAt: claims.exp,
    };
  } catch (error) {
    if (error instanceof errors.JOSEError) {
      return null;
    }

    throw error;
  }
}
