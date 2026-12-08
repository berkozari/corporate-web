import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import request from "supertest";
import { refreshResponseSchema } from "@corporate-web/contracts";
import { createApp } from "../src/app.js";
import { env } from "../src/config/env.js";
import { authConfig } from "../src/config/auth.js";
import { prisma, connectDatabase, disconnectDatabase } from "../src/lib/prisma.js";
import { generateRefreshToken, hashRefreshToken } from "../src/lib/refresh-token.js";
import { createCsrfToken, csrfCookieName, verifyCsrfToken } from "../src/lib/csrf.js";
import { hashPassword } from "../src/lib/password.js";
import { verifyAccessToken } from "../src/lib/jwt.js";
let passed = 0;
function check(name: string) {
  passed++;
  console.log(`[REFRESH_SMOKE] PASS: ${name}`);
}
async function main() {
  const origin = env.CORS_ORIGINS[0];
  assert.ok(origin);
  let userId: string | undefined;
  try {
    await connectDatabase();
    const user = await prisma.user.create({
      data: {
        email: `verification-${randomUUID()}@example.invalid`,
        displayName: "Refresh Verification",
        passwordHash: await hashPassword(randomBytes(32).toString("hex")),
        role: "AUTHOR",
      },
      select: { id: true },
    });
    userId = user.id;
    const app = createApp();
    async function session(expiresAt = new Date(Date.now() + 3600000)) {
      const credential = generateRefreshToken();
      const row = await prisma.authSession.create({
        data: { userId: user.id, refreshTokenHash: credential.tokenHash, expiresAt },
      });
      return { row, credential };
    }
    function send(token: string, includeCsrf = true) {
      const csrf = createCsrfToken(`session:${hashRefreshToken(token)}`, 900);
      const post = request(app)
        .post("/api/v1/auth/refresh")
        .set("Origin", origin)
        .set("Cookie", `${authConfig.refreshCookieName}=${token}; ${csrfCookieName}=${csrf}`);
      return includeCsrf ? post.set("X-CSRF-Token", csrf) : post;
    }
    const first = await session();
    const other = await session();
    await send(first.credential.token, false).expect(403);
    assert.equal(
      (await prisma.authSession.findUniqueOrThrow({ where: { id: first.row.id } }))
        .refreshTokenHash,
      first.credential.tokenHash,
    );
    check("Missing CSRF rejected without mutation");
    const res = await send(first.credential.token).expect(200);
    const data = refreshResponseSchema.parse(res.body).data;
    const cookies = res.headers["set-cookie"] as unknown as string[];
    const cookie = cookies.find((value) => value.startsWith(`${authConfig.refreshCookieName}=`));
    const token = cookie?.split(";")[0]?.split("=")[1];
    assert.ok(token && token !== first.credential.token && !res.text.includes(token));
    assert.ok(cookie?.includes("HttpOnly"));
    assert.equal(res.headers["cache-control"], "no-store");
    assert.equal(data.user.id, user.id);
    check("Rotation response and cookie confidentiality");
    const rotated = await prisma.authSession.findUniqueOrThrow({ where: { id: first.row.id } });
    assert.equal(rotated.refreshTokenHash, hashRefreshToken(token));
    assert.equal(rotated.expiresAt.getTime(), first.row.expiresAt.getTime());
    assert.equal(rotated.revokedAt, null);
    assert.equal(
      (
        await prisma.consumedRefreshToken.findUniqueOrThrow({
          where: { tokenHash: first.credential.tokenHash },
        })
      ).sessionId,
      first.row.id,
    );
    check("Atomic hash rotation and unchanged expiration");
    const claims = await verifyAccessToken(data.accessToken);
    assert.equal(claims?.sessionId, first.row.id);
    assert.ok(claims && claims.expiresAt * 1000 <= rotated.expiresAt.getTime());
    const csrfCookie = cookies.find((value) => value.startsWith(`${csrfCookieName}=`));
    assert.equal(csrfCookie?.split(";")[0]?.split("=")[1], data.csrfToken);
    assert.equal(
      verifyCsrfToken(`session:${hashRefreshToken(token)}`, data.csrfToken, data.csrfToken),
      true,
    );
    assert.equal(
      verifyCsrfToken(`session:${first.credential.tokenHash}`, data.csrfToken, data.csrfToken),
      false,
    );
    check("Access token and replacement CSRF issued");
    await send(first.credential.token).expect(401);
    const revoked = await prisma.authSession.findUniqueOrThrow({ where: { id: first.row.id } });
    assert.ok(revoked.revokedAt);
    assert.equal(revoked.revocationReason, "REFRESH_REPLAY");
    await send(token).expect(401);
    check("Replay revocation committed and successor rejected");
    await send(generateRefreshToken().token).expect(401);
    assert.equal(
      (await prisma.authSession.findUniqueOrThrow({ where: { id: other.row.id } })).revokedAt,
      null,
    );
    await send(other.credential.token).expect(200);
    check("Unknown token and replay leave other sessions usable");
    const concurrent = await session();
    const responses = await Promise.all([
      send(concurrent.credential.token),
      send(concurrent.credential.token),
    ]);
    assert.deepEqual(responses.map((r) => r.status).sort(), [200, 401]);
    assert.equal(
      await prisma.consumedRefreshToken.count({ where: { sessionId: concurrent.row.id } }),
      1,
    );
    const concurrentRow = await prisma.authSession.findUniqueOrThrow({
      where: { id: concurrent.row.id },
    });
    assert.ok(concurrentRow.revokedAt);
    assert.equal(concurrentRow.revocationReason, "REFRESH_REPLAY");
    check("Concurrent requests rotate once and commit replay revocation");
    const expired = await session(new Date(Date.now() - 1000));
    await send(expired.credential.token).expect(401);
    assert.equal(
      await prisma.consumedRefreshToken.count({ where: { sessionId: expired.row.id } }),
      0,
    );
    check("Expired session rejected without rotation");
    const disabled = await session();
    await prisma.user.update({ where: { id: user.id }, data: { isActive: false } });
    await send(disabled.credential.token).expect(401);
    assert.equal(
      await prisma.consumedRefreshToken.count({ where: { sessionId: disabled.row.id } }),
      0,
    );
    check("Inactive user rejected without rotation");
  } finally {
    try {
      if (userId) {
        await prisma.user.delete({ where: { id: userId } });
        assert.equal(await prisma.authSession.count({ where: { userId } }), 0);
        check("Temporary user and sessions removed");
      }
    } finally {
      await disconnectDatabase();
    }
  }
  assert.equal(passed, 10);
  console.log(`[REFRESH_SMOKE] ${passed}/10 checks passed`);
}
main().catch((error: unknown) => {
  console.error("[REFRESH_SMOKE] FAIL", {
    errorName: error instanceof Error ? error.name : "UnknownError",
    completedChecks: passed,
  });
  process.exitCode = 1;
});
