import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import request from "supertest";
import {
  csrfResponseSchema,
  loginResponseSchema,
  refreshResponseSchema,
  currentUserResponseSchema,
  authSessionListResponseSchema,
} from "@corporate-web/contracts";
import { createApp } from "../src/app.js";
import { env } from "../src/config/env.js";
import { authConfig } from "../src/config/auth.js";
import { prisma, connectDatabase, disconnectDatabase } from "../src/lib/prisma.js";
import { hashPassword } from "../src/lib/password.js";
import { csrfCookieName } from "../src/lib/csrf.js";
import { hashRefreshToken } from "../src/lib/refresh-token.js";
import { verifyAccessToken } from "../src/lib/jwt.js";

let passed = 0;
function check(label: string) {
  passed++;
  console.log(`[AUTH_LIFECYCLE] PASS: ${label}`);
}
function cookies(headers: Record<string, unknown>): Map<string, string> {
  const values = headers["set-cookie"];
  assert.ok(Array.isArray(values));
  const result = new Map<string, string>();
  for (const value of values) {
    assert.equal(typeof value, "string");
    const pair = String(value).split(";")[0] ?? "";
    const split = pair.indexOf("=");
    assert.ok(split > 0);
    if (pair.slice(split + 1)) result.set(pair.slice(0, split), pair.slice(split + 1));
  }
  return result;
}
function cookieHeader(values: Map<string, string>) {
  return [...values].map(([key, value]) => `${key}=${value}`).join("; ");
}
async function main() {
  const url = new URL(env.DATABASE_URL);
  assert.ok(
    env.NODE_ENV !== "production" && ["127.0.0.1", "localhost", "[::1]"].includes(url.hostname),
    "Local test database required",
  );
  const origin = env.CORS_ORIGINS[0];
  assert.ok(origin);
  const email = `lifecycle-${randomUUID()}@example.invalid`;
  const password = randomBytes(32).toString("hex");
  let userId: string | undefined;
  try {
    await connectDatabase();
    const user = await prisma.user.create({
      data: {
        email,
        displayName: "Lifecycle Verification",
        passwordHash: await hashPassword(password),
        role: "ADMIN",
      },
    });
    userId = user.id;
    const app = createApp();
    function credentials(
      data: { accessToken: string; csrfToken: string },
      headers: Record<string, unknown>,
    ) {
      const jar = cookies(headers);
      const refresh = jar.get(authConfig.refreshCookieName);
      assert.ok(refresh);
      assert.equal(jar.get(csrfCookieName), data.csrfToken);
      return {
        bearer: `Bearer ${data.accessToken}`,
        access: data.accessToken,
        csrf: data.csrfToken,
        refresh,
        cookie: cookieHeader(jar),
      };
    }
    async function login() {
      const pre = await request(app)
        .get("/api/v1/auth/csrf")
        .set("Origin", origin)
        .set("X-CSRF-Token", "fetch")
        .expect(200);
      const csrf = csrfResponseSchema.parse(pre.body).data.csrfToken;
      const response = await request(app)
        .post("/api/v1/auth/login")
        .set("Origin", origin)
        .set("Cookie", cookieHeader(cookies(pre.headers)))
        .set("X-CSRF-Token", csrf)
        .send({ email, password })
        .expect(200);
      const data = loginResponseSchema.parse(response.body).data;
      assert.equal(data.user.id, user.id);
      const result = credentials(data, response.headers);
      assert.ok(!response.text.includes(result.refresh));
      return result;
    }
    type Credential = Awaited<ReturnType<typeof login>>;
    function me(c: Credential) {
      return request(app).get("/api/v1/users/me").set("Authorization", c.bearer);
    }
    function settings(c: Credential) {
      return request(app).get("/api/v1/admin/settings?limit=1").set("Authorization", c.bearer);
    }
    function mutation(endpoint: string, c: Credential, csrf = c.csrf) {
      return request(app)
        .post(`/api/v1/auth/${endpoint}`)
        .set("Origin", origin)
        .set("Authorization", c.bearer)
        .set("Cookie", c.cookie)
        .set("X-CSRF-Token", csrf);
    }
    const first = await login();
    const second = await login();
    const claims = await verifyAccessToken(first.access);
    assert.ok(claims);
    const session = await prisma.authSession.findUniqueOrThrow({ where: { id: claims.sessionId } });
    assert.equal(session.refreshTokenHash, hashRefreshToken(first.refresh));
    check("Real CSRF bootstrap, login and session persistence");
    assert.equal(
      currentUserResponseSchema.parse((await me(first).expect(200)).body).data.id,
      user.id,
    );
    const listed = authSessionListResponseSchema.parse(
      (
        await request(app)
          .get("/api/v1/auth/sessions")
          .set("Authorization", first.bearer)
          .expect(200)
      ).body,
    );
    assert.equal(listed.meta.pagination.total, 2);
    assert.equal(listed.data.find((item) => item.isCurrent)?.id, claims.sessionId);
    check("Current user and active session list");
    await settings(first).expect(200);
    await prisma.user.update({ where: { id: user.id }, data: { role: "AUTHOR" } });
    await settings(first).expect(403);
    assert.equal(
      currentUserResponseSchema.parse((await me(first).expect(200)).body).data.role,
      "AUTHOR",
    );
    check("Role downgrade applies to the existing access token");
    const denied = await mutation("refresh", first, second.csrf).expect(403);
    assert.equal(denied.headers["set-cookie"], undefined);
    assert.equal(
      (await prisma.authSession.findUniqueOrThrow({ where: { id: claims.sessionId } }))
        .refreshTokenHash,
      session.refreshTokenHash,
    );
    check("Cross-session CSRF rejected without mutation");
    const rotatedResponse = await mutation("refresh", first).expect(200);
    const rotated = credentials(
      refreshResponseSchema.parse(rotatedResponse.body).data,
      rotatedResponse.headers,
    );
    assert.notEqual(rotated.refresh, first.refresh);
    const replacement = await verifyAccessToken(rotated.access);
    assert.equal(replacement?.sessionId, claims.sessionId);
    const after = await prisma.authSession.findUniqueOrThrow({ where: { id: claims.sessionId } });
    assert.equal(after.refreshTokenHash, hashRefreshToken(rotated.refresh));
    assert.equal(after.expiresAt.getTime(), session.expiresAt.getTime());
    assert.equal(
      (
        await prisma.consumedRefreshToken.findUniqueOrThrow({
          where: { tokenHash: hashRefreshToken(first.refresh) },
        })
      ).sessionId,
      claims.sessionId,
    );
    await me(rotated).expect(200);
    check("Refresh rotates actual cookies and preserves absolute expiration");
    await mutation("refresh", first).expect(401);
    await me(first).expect(401);
    await me(rotated).expect(401);
    await mutation("refresh", rotated).expect(401);
    await me(second).expect(200);
    assert.equal(
      (await prisma.authSession.findUniqueOrThrow({ where: { id: claims.sessionId } }))
        .revocationReason,
      "REFRESH_REPLAY",
    );
    check("Replay commits revocation and rejects both JWTs; other session survives");
    const loggedOut = await mutation("logout", second).expect(204);
    const cleared = loggedOut.headers["set-cookie"] as unknown as string[];
    assert.ok(Array.isArray(cleared));
    assert.ok(cleared.some((value) => value.startsWith(`${authConfig.refreshCookieName}=;`)));
    assert.ok(cleared.some((value) => value.startsWith(`${csrfCookieName}=;`)));
    await me(second).expect(401);
    check("Logout clears actual cookies and invalidates the session");
    const third = await login();
    const fourth = await login();
    await mutation("logout-all", third).expect(204);
    await me(third).expect(401);
    await me(fourth).expect(401);
    assert.equal(
      await prisma.authSession.count({ where: { userId: user.id, revokedAt: null } }),
      0,
    );
    check("Logout-all revokes all remaining sessions");
  } finally {
    try {
      if (userId) {
        const sessions = await prisma.authSession.findMany({
          where: { userId },
          select: { id: true },
        });
        await prisma.user.delete({ where: { id: userId } });
        assert.equal(await prisma.authSession.count({ where: { userId } }), 0);
        assert.equal(
          await prisma.consumedRefreshToken.count({
            where: { sessionId: { in: sessions.map((item) => item.id) } },
          }),
          0,
        );
        check("Temporary user, sessions and consumed tokens removed");
      }
    } finally {
      await disconnectDatabase();
    }
  }
  assert.equal(passed, 9);
  console.log(`[AUTH_LIFECYCLE] ${passed}/9 checks passed`);
}
main().catch((error: unknown) => {
  console.error("[AUTH_LIFECYCLE] FAIL", {
    errorName: error instanceof Error ? error.name : "UnknownError",
    completedChecks: passed,
  });
  process.exitCode = 1;
});
