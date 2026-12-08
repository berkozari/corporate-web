import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import request from "supertest";
import { csrfResponseSchema, loginResponseSchema } from "@corporate-web/contracts";
import { createApp } from "../src/app.js";
import { env } from "../src/config/env.js";
import { prisma, connectDatabase, disconnectDatabase } from "../src/lib/prisma.js";
import { hashPassword } from "../src/lib/password.js";
import { hashRefreshToken } from "../src/lib/refresh-token.js";
import { verifyAccessToken } from "../src/lib/jwt.js";
import { consumeLoginAttempt } from "../src/lib/login-rate-limit.js";

let passed = 0;
function check(name: string) {
  passed++;
  console.log(`[LOGIN_SMOKE] PASS: ${name}`);
}
async function main() {
  const email = `verification-${randomUUID()}@example.invalid`;
  const password = randomBytes(32).toString("hex");
  const origin = env.CORS_ORIGINS[0];
  assert.ok(origin);
  let userId: string | undefined;
  try {
    await connectDatabase();
    const user = await prisma.user.create({
      data: {
        email,
        displayName: "Login Verification",
        passwordHash: await hashPassword(password),
        role: "AUTHOR",
      },
      select: { id: true },
    });
    userId = user.id;
    const app = createApp();
    const csrfResponse = await request(app)
      .get("/api/v1/auth/csrf")
      .set("Origin", origin)
      .set("X-CSRF-Token", "fetch")
      .expect(200);
    const csrf = csrfResponseSchema.parse(csrfResponse.body).data.csrfToken;
    // Manual cookie forwarding also works when testing Secure cookies over local HTTP.
    const preCookies = csrfResponse.headers["set-cookie"] as unknown as string[];
    assert.ok(Array.isArray(preCookies));
    const cookie = preCookies.map((value) => value.split(";")[0]).join("; ");
    check("Pre-session and signed CSRF issued");
    await request(app)
      .post("/api/v1/auth/login")
      .set("Origin", origin)
      .send({ email, password })
      .expect(403);
    check("Missing CSRF rejected");
    const bad = await request(app)
      .post("/api/v1/auth/login")
      .set("Origin", origin)
      .set("Cookie", cookie)
      .set("X-CSRF-Token", csrf)
      .send({ email, password: "wrong-password" })
      .expect(401);
    assert.match(bad.text, /"message":"Invalid email or password"/);
    assert.equal(await prisma.authSession.count({ where: { userId } }), 0);
    check("Invalid credentials create no session");
    const res = await request(app)
      .post("/api/v1/auth/login")
      .set("Origin", origin)
      .set("Cookie", cookie)
      .set("X-CSRF-Token", csrf)
      .send({ email, password })
      .expect(200);
    const data = loginResponseSchema.parse(res.body).data;
    assert.equal(data.user.id, userId);
    assert.equal(res.headers["cache-control"], "no-store");
    check("Login response contract and no-store");
    const claims = await verifyAccessToken(data.accessToken);
    assert.equal(claims?.userId, userId);
    assert.ok(claims?.sessionId);
    check("Access token verified");
    const cookies = res.headers["set-cookie"] as unknown as string[];
    const refreshCookie = cookies.find((value) => value.startsWith("corporate_web_refresh="));
    assert.ok(refreshCookie?.includes("HttpOnly"));
    const token = refreshCookie?.split(";")[0]?.split("=")[1];
    assert.ok(token);
    assert.ok(!res.text.includes(token));
    check("Refresh credential confined to cookie");
    const session = await prisma.authSession.findUniqueOrThrow({ where: { id: claims.sessionId } });
    assert.equal(session.userId, userId);
    assert.equal(session.refreshTokenHash, hashRefreshToken(token));
    assert.equal(session.revokedAt, null);
    assert.ok(claims.expiresAt * 1000 <= session.expiresAt.getTime());
    check("Session and refresh hash persisted");
    const limiterPrefix = randomBytes(4).toString("hex");
    const limiterId = `2001:db8:${limiterPrefix.slice(0, 4)}:${limiterPrefix.slice(4)}::1`;
    for (let i = 0; i < 10; i++)
      assert.equal(await consumeLoginAttempt(limiterId, email + ":limiter"), 0);
    assert.ok((await consumeLoginAttempt(limiterId, email + ":limiter")) > 0);
    check("Real Redis account limit");
  } finally {
    try {
      if (userId) {
        await prisma.user.delete({ where: { id: userId } });
        assert.equal(await prisma.user.count({ where: { email } }), 0);
        assert.equal(await prisma.authSession.count({ where: { userId } }), 0);
        check("Temporary user and session removed");
      }
    } finally {
      await disconnectDatabase();
    }
  }
  console.log(`[LOGIN_SMOKE] ${passed}/9 checks passed`);
}
main().catch((error: unknown) => {
  console.error("[LOGIN_SMOKE] FAIL", {
    errorName: error instanceof Error ? error.name : "UnknownError",
    completedChecks: passed,
  });
  process.exitCode = 1;
});
