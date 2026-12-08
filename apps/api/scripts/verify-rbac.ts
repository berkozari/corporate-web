import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import request from "supertest";
import { createApp } from "../src/app.js";
import { prisma, connectDatabase, disconnectDatabase } from "../src/lib/prisma.js";
import { hashPassword } from "../src/lib/password.js";
import { generateRefreshToken } from "../src/lib/refresh-token.js";
import { signAccessToken } from "../src/lib/jwt.js";

let passed = 0;
function check(name: string) {
  passed++;
  console.log(`[RBAC_SMOKE] PASS: ${name}`);
}
async function main() {
  const key = `verification.rbac${randomUUID().replaceAll("-", "")}`;
  const endpoint = "/api/v1/admin/settings";
  const ids: string[] = [];
  try {
    await connectDatabase();
    const hash = await hashPassword(randomBytes(32).toString("hex"));
    async function fixture(role: "ADMIN" | "EDITOR" | "AUTHOR") {
      const user = await prisma.user.create({
        data: {
          email: `verification-${randomUUID()}@example.invalid`,
          displayName: "RBAC Verification",
          passwordHash: hash,
          role,
        },
        select: { id: true },
      });
      ids.push(user.id);
      const session = await prisma.authSession.create({
        data: {
          userId: user.id,
          refreshTokenHash: generateRefreshToken().tokenHash,
          expiresAt: new Date(Date.now() + 3600000),
        },
      });
      const access = await signAccessToken({
        userId: user.id,
        sessionId: session.id,
        sessionExpiresAt: session.expiresAt,
      });
      return { user, session, header: `Bearer ${access.token}` };
    }
    const admin = await fixture("ADMIN"),
      editor = await fixture("EDITOR"),
      author = await fixture("AUTHOR");
    const app = createApp();
    await request(app).get(endpoint).expect(401);
    check("Unauthenticated request rejected");
    for (const denied of [editor, author]) {
      await request(app).get(endpoint).set("Authorization", denied.header).expect(403);
      await request(app).get(`${endpoint}/${key}`).set("Authorization", denied.header).expect(403);
      await request(app)
        .post(endpoint)
        .set("Authorization", denied.header)
        .send({ key, value: true })
        .expect(403);
      await request(app)
        .patch(`${endpoint}/${key}`)
        .set("Authorization", denied.header)
        .send({ value: true })
        .expect(403);
      await request(app)
        .delete(`${endpoint}/${key}`)
        .set("Authorization", denied.header)
        .expect(403);
    }
    assert.equal(await prisma.systemSetting.count({ where: { key } }), 0);
    check("EDITOR and AUTHOR denied all five operations");
    await request(app)
      .post(endpoint)
      .set("Authorization", admin.header)
      .send({ key, value: true, isPublic: true })
      .expect(400);
    assert.equal(await prisma.systemSetting.count({ where: { key } }), 0);
    check("Mass assignment rejected without persistence");
    const created = await request(app)
      .post(endpoint)
      .set("Authorization", admin.header)
      .send({ key, value: true, group: "SYSTEM" })
      .expect(201);
    assert.equal(created.body.data.isPublic, false);
    assert.equal((await prisma.systemSetting.findUniqueOrThrow({ where: { key } })).value, true);
    check("ADMIN creates private setting");
    const response = await request(app)
      .get(`${endpoint}/${key}`)
      .set("Authorization", admin.header)
      .expect(200);
    assert.equal(response.body.data.key, key);
    assert.equal(response.headers["cache-control"], "no-store");
    const page = await request(app)
      .get(`${endpoint}?group=SYSTEM&limit=1`)
      .set("Authorization", admin.header)
      .expect(200);
    assert.equal(page.body.meta.pagination.limit, 1);
    assert.ok(page.body.meta.pagination.total >= 1);
    check("ADMIN read and pagination");
    await request(app)
      .patch(`${endpoint}/${key}`)
      .set("Authorization", admin.header)
      .send({ value: false })
      .expect(200);
    assert.equal((await prisma.systemSetting.findUniqueOrThrow({ where: { key } })).value, false);
    check("ADMIN update persists");
    await request(app)
      .post(endpoint)
      .set("Authorization", admin.header)
      .send({ key, value: true })
      .expect(409);
    check("Duplicate setting rejected");
    await prisma.user.update({ where: { id: admin.user.id }, data: { role: "EDITOR" } });
    await request(app).delete(`${endpoint}/${key}`).set("Authorization", admin.header).expect(403);
    assert.equal(await prisma.systemSetting.count({ where: { key } }), 1);
    check("Role downgrade applies to existing JWT");
    await prisma.user.update({ where: { id: admin.user.id }, data: { role: "ADMIN" } });
    await request(app).delete(`${endpoint}/${key}`).set("Authorization", admin.header).expect(204);
    await request(app).get(`${endpoint}/${key}`).set("Authorization", admin.header).expect(404);
    check("ADMIN delete and not-found handling");
    await prisma.authSession.update({
      where: { id: admin.session.id },
      data: { revokedAt: new Date(), revocationReason: "LOGOUT" },
    });
    await request(app).get(endpoint).set("Authorization", admin.header).expect(401);
    check("Revoked ADMIN session denied");
  } finally {
    try {
      await prisma.systemSetting.deleteMany({ where: { key } });
      if (ids.length) await prisma.user.deleteMany({ where: { id: { in: ids } } });
      assert.equal(await prisma.systemSetting.count({ where: { key } }), 0);
      if (ids.length) assert.equal(await prisma.user.count({ where: { id: { in: ids } } }), 0);
      check("Temporary fixtures removed");
    } finally {
      await disconnectDatabase();
    }
  }
  console.log(`[RBAC_SMOKE] ${passed}/11 checks passed`);
}
main().catch((error: unknown) => {
  console.error("[RBAC_SMOKE] FAIL", {
    errorName: error instanceof Error ? error.name : "UnknownError",
    completedChecks: passed,
  });
  process.exitCode = 1;
});
