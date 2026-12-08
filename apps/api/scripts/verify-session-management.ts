import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import request from "supertest";
import { currentUserResponseSchema, authSessionListResponseSchema } from "@corporate-web/contracts";
import { createApp } from "../src/app.js";
import { env } from "../src/config/env.js";
import { authConfig } from "../src/config/auth.js";
import { prisma, connectDatabase, disconnectDatabase } from "../src/lib/prisma.js";
import { hashPassword } from "../src/lib/password.js";
import { signAccessToken } from "../src/lib/jwt.js";
import { generateRefreshToken } from "../src/lib/refresh-token.js";
import { createCsrfToken, csrfCookieName } from "../src/lib/csrf.js";
import { PrismaRefreshSessionRepository } from "../src/repositories/refresh-session.repository.js";
let passed = 0;
function check(name: string) {
  passed++;
  console.log(`[SESSION_SMOKE] PASS: ${name}`);
}
async function main() {
  const origin = env.CORS_ORIGINS[0];
  assert.ok(origin);
  const ids: string[] = [];
  try {
    await connectDatabase();
    const passwordHash = await hashPassword(randomBytes(32).toString("hex"));
    async function user() {
      const row = await prisma.user.create({
        data: {
          email: `verification-${randomUUID()}@example.invalid`,
          displayName: "Session Verification",
          passwordHash,
          role: "AUTHOR",
        },
        select: { id: true },
      });
      ids.push(row.id);
      return row.id;
    }
    const owner = await user();
    const foreign = await user();
    const app = createApp();
    async function session(userId: string) {
      const credential = generateRefreshToken();
      const row = await prisma.authSession.create({
        data: {
          userId,
          refreshTokenHash: credential.tokenHash,
          expiresAt: new Date(Date.now() + 3600000),
        },
      });
      const access = await signAccessToken({
        userId,
        sessionId: row.id,
        sessionExpiresAt: row.expiresAt,
      });
      return { row, credential, header: `Bearer ${access.token}` };
    }
    type Fixture = Awaited<ReturnType<typeof session>>;
    function me(fixture: Fixture) {
      return request(app).get("/api/v1/users/me").set("Authorization", fixture.header);
    }
    function revoke(fixture: Fixture, id: string) {
      return request(app)
        .delete(`/api/v1/auth/sessions/${id}`)
        .set("Authorization", fixture.header);
    }
    function logout(endpoint: string, bearer: Fixture, cookie = bearer, csrfHeader = true) {
      const csrf = createCsrfToken(`session:${cookie.credential.tokenHash}`, 900);
      const req = request(app)
        .post(`/api/v1/auth/${endpoint}`)
        .set("Origin", origin)
        .set("Authorization", bearer.header)
        .set(
          "Cookie",
          `${authConfig.refreshCookieName}=${cookie.credential.token}; ${csrfCookieName}=${csrf}`,
        );
      return csrfHeader ? req.set("X-CSRF-Token", csrf) : req;
    }
    const first = await session(owner),
      second = await session(owner),
      outsider = await session(foreign);
    await request(app).get("/api/v1/users/me").expect(401);
    const response = await me(first).expect(200);
    assert.equal(currentUserResponseSchema.parse(response.body).data.id, owner);
    assert.equal(response.headers["cache-control"], "no-store");
    check("Current user and bearer authentication");
    await prisma.user.update({ where: { id: owner }, data: { role: "EDITOR" } });
    assert.equal(
      currentUserResponseSchema.parse((await me(first).expect(200)).body).data.role,
      "EDITOR",
    );
    check("Current role read from database");
    const list = authSessionListResponseSchema.parse(
      (
        await request(app)
          .get("/api/v1/auth/sessions?limit=1")
          .set("Authorization", first.header)
          .expect(200)
      ).body,
    );
    assert.equal(list.meta.pagination.total, 2);
    assert.equal(list.data.length, 1);
    const complete = authSessionListResponseSchema.parse(
      (
        await request(app)
          .get("/api/v1/auth/sessions")
          .set("Authorization", first.header)
          .expect(200)
      ).body,
    );
    assert.equal(complete.data.find((s) => s.isCurrent)?.id, first.row.id);
    assert.ok(!complete.data.some((s) => s.id === outsider.row.id));
    check("Owned session pagination and safe current marker");
    await revoke(first, outsider.row.id).expect(404);
    await revoke(first, randomUUID()).expect(404);
    await me(outsider).expect(200);
    check("Foreign and unknown targets rejected");
    await logout("logout", first, first, false).expect(403);
    await me(first).expect(200);
    check("CSRF failure leaves session active");
    await logout("logout-all", first, second).expect(401);
    await me(first).expect(200);
    await me(second).expect(200);
    check("Mismatched bearer and cookie cannot revoke sessions");
    const loggedOut = await logout("logout", first).expect(204);
    const cookies = loggedOut.headers["set-cookie"] as unknown as string[];
    assert.ok(
      cookies.some(
        (c) =>
          c.startsWith(`${authConfig.refreshCookieName}=`) &&
          c.includes("Expires=Thu, 01 Jan 1970"),
      ),
    );
    assert.ok(cookies.some((c) => c.startsWith(`${csrfCookieName}=`)));
    await me(first).expect(401);
    await me(second).expect(200);
    await logout("logout", first).expect(204);
    assert.equal(
      (await prisma.authSession.findUniqueOrThrow({ where: { id: first.row.id } }))
        .revocationReason,
      "LOGOUT",
    );
    check("Logout commits, clears cookies and rejects old JWT only");
    const third = await session(owner);
    await revoke(second, third.row.id).expect(204);
    await me(third).expect(401);
    await me(second).expect(200);
    assert.equal(
      (await prisma.authSession.findUniqueOrThrow({ where: { id: third.row.id } }))
        .revocationReason,
      "USER_REVOKED",
    );
    check("Individual revocation is scoped to target session");
    const replay = await session(owner);
    const repository = new PrismaRefreshSessionRepository();
    const next = generateRefreshToken();
    assert.equal(
      (await repository.rotate(replay.credential.tokenHash, next.tokenHash)).kind,
      "rotated",
    );
    assert.equal(
      (await repository.rotate(replay.credential.tokenHash, generateRefreshToken().tokenHash)).kind,
      "replay",
    );
    await me(replay).expect(401);
    await me(second).expect(200);
    check("Refresh replay invalidates existing bearer token");
    const stale = await session(owner);
    assert.equal(
      (await repository.rotate(stale.credential.tokenHash, generateRefreshToken().tokenHash)).kind,
      "rotated",
    );
    await logout("logout", stale).expect(204);
    await me(stale).expect(401);
    check("Logout using consumed credential revokes rotated session");
    const expired = await session(owner);
    await prisma.authSession.update({
      where: { id: expired.row.id },
      data: { expiresAt: new Date(Date.now() - 1000) },
    });
    await me(expired).expect(401);
    const disabled = await session(owner);
    await prisma.user.update({ where: { id: owner }, data: { isActive: false } });
    await me(disabled).expect(401);
    await prisma.user.update({ where: { id: owner }, data: { isActive: true } });
    check("Expired session and inactive user rejected");
    const last = await session(owner);
    await logout("logout-all", second).expect(204);
    await me(second).expect(401);
    await me(last).expect(401);
    await me(outsider).expect(200);
    assert.equal(await prisma.authSession.count({ where: { userId: owner, revokedAt: null } }), 0);
    assert.equal(
      (await prisma.authSession.findUniqueOrThrow({ where: { id: first.row.id } }))
        .revocationReason,
      "LOGOUT",
    );
    check("Logout-all revokes only owner sessions and preserves history");
  } finally {
    try {
      if (ids.length) {
        await prisma.user.deleteMany({ where: { id: { in: ids } } });
        assert.equal(await prisma.authSession.count({ where: { userId: { in: ids } } }), 0);
        check("Temporary fixtures removed");
      }
    } finally {
      await disconnectDatabase();
    }
  }
  assert.equal(passed, 13);
  console.log(`[SESSION_SMOKE] ${passed}/13 checks passed`);
}
main().catch((error: unknown) => {
  console.error("[SESSION_SMOKE] FAIL", {
    errorName: error instanceof Error ? error.name : "UnknownError",
    completedChecks: passed,
  });
  process.exitCode = 1;
});
