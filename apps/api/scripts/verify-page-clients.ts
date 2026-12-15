import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import request from "supertest";
import {
  clientDetailResponseSchema,
  clientListResponseSchema,
  clientTranslationResponseSchema,
  clientTranslationListResponseSchema,
  clientMediaResponseSchema,
} from "@corporate-web/contracts";
import { env } from "../src/config/env.js";
import { createApp } from "../src/app.js";
import { prisma, connectDatabase, disconnectDatabase } from "../src/lib/prisma.js";
import { generateRefreshToken } from "../src/lib/refresh-token.js";
import { signAccessToken } from "../src/lib/jwt.js";
import { hashPassword } from "../src/lib/password.js";
import { createMediaIdentity } from "../src/modules/media/media-domain.js";
import { clientMediaKey } from "../src/modules/corporate-content/client.repository.js";
import { requestMediaDeletion } from "../src/modules/media/media-deletion.js";

let passed = 0;
function check(label: string): void {
  passed++;
  console.log(`[CLIENT_MANAGEMENT] PASS: ${label}`);
}
async function main(): Promise<void> {
  const db = new URL(env.DATABASE_URL);
  const redis = new URL(env.REDIS_URL);
  assert.ok(
    env.NODE_ENV !== "production" &&
      ["localhost", "127.0.0.1", "[::1]"].includes(db.hostname) &&
      db.port === "5435" &&
      ["/corporate_web", "/corporate_web_test"].includes(db.pathname),
    "Local database required",
  );
  assert.ok(
    ["localhost", "127.0.0.1", "[::1]"].includes(redis.hostname) && redis.port === "6382",
    "Local Redis required",
  );
  assert.ok(
    process.env.PAGE_SMOKE_CSRF_KEY && env.AUTH_CSRF_SECRET === process.env.PAGE_SMOKE_CSRF_KEY,
    "Run through the isolated HTTP smoke command",
  );
  const users: string[] = [];
  const assets: string[] = [];
  const records: string[] = [];
  const related: string[] = [];
  const relatedTestimonials: string[] = [];
  const prefix = `client-smoke-${randomUUID()}`;
  try {
    await connectDatabase();
    const passwordHash = await hashPassword(randomUUID());
    async function user(role: "ADMIN" | "EDITOR" | "AUTHOR") {
      const u = await prisma.user.create({
        data: {
          email: `${randomUUID()}@example.invalid`,
          displayName: "Client HTTP smoke",
          passwordHash,
          role,
        },
      });
      users.push(u.id);
      const token = generateRefreshToken();
      const session = await prisma.authSession.create({
        data: {
          userId: u.id,
          refreshTokenHash: token.tokenHash,
          expiresAt: new Date(Date.now() + 600000),
        },
      });
      const access = await signAccessToken({
        userId: u.id,
        sessionId: session.id,
        sessionExpiresAt: session.expiresAt,
      });
      return `Bearer ${access.token}`;
    }
    async function asset(ready: boolean) {
      const identity = createMediaIdentity();
      await prisma.mediaAsset.create({
        data: {
          ...identity,
          originalFilename: "fixture.png",
          kind: "IMAGE",
          expectedMimeType: "image/png",
          expectedSizeBytes: 8n,
          uploadExpiresAt: new Date(Date.now() + 600000),
          ...(ready
            ? {
                status: "READY",
                mimeType: "image/png",
                sizeBytes: 8n,
                checksumSha256: "a".repeat(64),
                width: 1,
                height: 1,
              }
            : {}),
        },
      });
      assets.push(identity.id);
      return identity.id;
    }
    const admin = await user("ADMIN");
    const editor = await user("EDITOR");
    const author = await user("AUTHOR");
    const app = createApp();
    const base = "/api/v1/admin/clients";
    const payload = {
      name: `${prefix} Alpha`,
      description: "Keep description",
      position: 5,
      isFeatured: true,
    };
    const get = (path = "", header = admin) =>
      request(app)
        .get(base + path)
        .set("Authorization", header);
    const post = (data: object, header = admin) =>
      request(app).post(base).set("Authorization", header).send(data);
    const patch = (path: string, data: object, header = admin) =>
      request(app)
        .patch(base + path)
        .set("Authorization", header)
        .send(data);
    const put = (path: string, data: object, header = admin) =>
      request(app)
        .put(base + path)
        .set("Authorization", header)
        .send(data);
    const remove = (path: string, header = admin) =>
      request(app)
        .delete(base + path)
        .set("Authorization", header);
    assert.equal((await request(app).get(base)).status, 401);
    assert.equal((await request(app).post(base).send(payload)).status, 401);
    for (const actor of [editor, author]) {
      const path = `/${randomUUID()}`;
      assert.equal((await get("", actor)).status, 403);
      assert.equal((await get(path, actor)).status, 403);
      assert.equal((await post(payload, actor)).status, 403);
      assert.equal((await patch(path, { name: "Denied" }, actor)).status, 403);
      assert.equal((await remove(path, actor)).status, 403);
      assert.equal((await put(`${path}/translations/tr`, { locale: "tr" }, actor)).status, 403);
      assert.equal((await patch(`${path}/media`, { logoMediaId: null }, actor)).status, 403);
    }
    check("Authentication and default-deny permissions");
    async function create(data: object) {
      const response = await post(data);
      assert.equal(response.status, 201);
      const row = clientDetailResponseSchema.parse(response.body).data;
      records.push(row.id);
      assert.match(response.headers["cache-control"], /no-store/);
      return row;
    }
    const a = await create(payload);
    const b = await create({ name: `${prefix} Beta`, position: 1 });
    assert.equal(a.isVisible, false);
    assert.equal(b.isFeatured, false);
    assert.equal((await get(`/${a.id}`)).status, 200);
    check("Create and editorial defaults");
    const duplicate = await create(payload);
    assert.notEqual(duplicate.id, a.id);
    assert.equal((await remove(`/${duplicate.id}`)).status, 204);
    assert.equal((await post({ ...payload, name: " " })).status, 400);
    assert.equal((await post({ name: " " })).status, 400);
    assert.equal((await patch(`/${a.id}`, {})).status, 400);
    assert.equal((await patch(`/${a.id}`, { status: "PUBLISHED" })).status, 400);
    assert.equal((await get("/invalid")).status, 400);
    check("Strict validation and non-unique labels");
    const updated = await patch(`/${a.id}`, { name: `${prefix} Updated`, isVisible: true });
    assert.equal(updated.status, 200);
    const row = clientDetailResponseSchema.parse(updated.body).data;
    assert.equal(row.description, payload.description);
    assert.equal(row.position, 5);
    assert.equal(row.isFeatured, true);
    check("PATCH preserves omitted fields");
    const first = clientListResponseSchema.parse(
      (await get(`?search=${prefix}&limit=1&page=1`)).body,
    );
    assert.equal(first.meta.pagination.total, 2);
    assert.equal(first.data[0]?.id, b.id);
    assert.ok(first.data.every((item) => !("description" in item)));
    const second = clientListResponseSchema.parse(
      (await get(`?search=${prefix}&limit=1&page=2`)).body,
    );
    assert.equal(second.data[0]?.id, a.id);
    const visible = clientListResponseSchema.parse(
      (await get(`?search=${prefix}&isVisible=true&isFeatured=true`)).body,
    );
    assert.deepEqual(
      visible.data.map((item) => item.id),
      [a.id],
    );
    assert.equal((await get("?limit=101")).status, 400);
    check("Pagination, search, filtering and ordering");
    const path = `/${a.id}/translations/tr`;
    const tr = { locale: "tr", name: `${prefix} Türkçe`, description: "Türkçe açıklama" };
    assert.equal((await get(path)).status, 404);
    const translated = await put(path, tr);
    assert.equal(translated.status, 200);
    assert.equal(clientTranslationResponseSchema.parse(translated.body).data.name, tr.name);
    assert.equal((await put(path, { ...tr, isVisible: true })).status, 400);
    assert.equal((await put(`/${a.id}/translations/en`, tr)).status, 400);
    assert.equal((await put(path, { ...tr, locale: "en" })).status, 400);
    assert.equal((await put(path, { ...tr, name: `${prefix} Türkçe güncel` })).status, 200);
    assert.equal(
      clientTranslationListResponseSchema.parse((await get(`/${a.id}/translations`)).body).data
        .length,
      1,
    );
    assert.equal(
      clientListResponseSchema.parse(
        (await get(`?search=${encodeURIComponent(`${prefix} Türkçe`)}`)).body,
      ).data[0]?.id,
      a.id,
    );
    assert.equal((await remove(path)).status, 204);
    assert.equal((await get(path)).status, 404);
    assert.equal((await put(path, tr)).status, 200);
    check("Turkish translation lifecycle and search");
    const ready = await asset(true);
    const replacement = await asset(true);
    const pending = await asset(false);
    const media = `/${a.id}/media`;
    assert.equal(clientMediaResponseSchema.parse((await get(media)).body).data.logoMediaId, null);
    assert.equal((await patch(media, { logoMediaId: pending })).status, 409);
    assert.equal((await patch(media, { logoMediaId: randomUUID() })).status, 404);
    assert.equal((await patch(media, { logoMediaId: ready })).status, 200);
    assert.equal(
      await prisma.mediaReference.count({
        where: { ownerKey: clientMediaKey(a.id), mediaAssetId: ready },
      }),
      1,
    );
    await assert.rejects(() => requestMediaDeletion(ready), { code: "MEDIA_IN_USE" });
    assert.equal((await patch(media, { logoMediaId: pending })).status, 409);
    assert.equal(clientMediaResponseSchema.parse((await get(media)).body).data.logoMediaId, ready);
    assert.equal((await patch(media, { logoMediaId: replacement })).status, 200);
    assert.equal(
      await prisma.mediaReference.count({
        where: { ownerKey: clientMediaKey(a.id), mediaAssetId: ready },
      }),
      0,
    );
    assert.equal((await patch(media, { logoMediaId: null })).status, 200);
    assert.equal(
      await prisma.mediaReference.count({ where: { ownerKey: clientMediaKey(a.id) } }),
      0,
    );
    assert.equal((await patch(media, { logoMediaId: ready })).status, 200);
    check("Media readiness, atomic replacement, detach and deletion protection");
    const project = await prisma.project.create({
      data: { title: `${prefix} Project`, slug: `${prefix}-project`, clientId: a.id },
    });
    related.push(project.id);
    assert.equal((await remove(`/${a.id}`)).status, 409);
    assert.equal(clientMediaResponseSchema.parse((await get(media)).body).data.logoMediaId, ready);
    assert.equal(await prisma.clientTranslation.count({ where: { clientId: a.id } }), 1);
    await prisma.project.delete({ where: { id: project.id } });
    const testimonial = await prisma.testimonial.create({
      data: { authorName: `${prefix} Author`, quote: "Fixture", clientId: a.id },
    });
    relatedTestimonials.push(testimonial.id);
    assert.equal((await remove(`/${a.id}`)).status, 409);
    assert.equal(clientMediaResponseSchema.parse((await get(media)).body).data.logoMediaId, ready);
    await prisma.testimonial.delete({ where: { id: testimonial.id } });
    check("Project and testimonial restrict deletion; logo and translation rollback");
    assert.equal((await request(app).get("/api/v1/public/clients")).status, 404);

    assert.equal((await remove(`/${a.id}`)).status, 204);
    assert.equal(await prisma.clientTranslation.count({ where: { clientId: a.id } }), 0);
    assert.ok(await prisma.mediaAsset.findUnique({ where: { id: ready }, select: { id: true } }));
    assert.equal(
      await prisma.mediaReference.count({ where: { ownerKey: clientMediaKey(a.id) } }),
      0,
    );
    assert.equal((await get(`/${a.id}`)).status, 404);
    assert.equal((await patch(`/${a.id}`, { name: "Missing" })).status, 404);
    assert.equal((await remove(`/${a.id}`)).status, 404);
    check("Delete cascade and no public endpoint");
  } finally {
    try {
      const rows = await prisma.client.findMany({
        where: { OR: [{ id: { in: records } }, { name: { startsWith: prefix } }] },
        select: { id: true },
      });
      await prisma.$transaction(async (tx) => {
        await tx.project.deleteMany({ where: { id: { in: related } } });
        await tx.testimonial.deleteMany({ where: { id: { in: relatedTestimonials } } });
        await tx.mediaReference.deleteMany({
          where: { ownerKey: { in: rows.map((row) => clientMediaKey(row.id)) } },
        });
        await tx.client.deleteMany({ where: { id: { in: rows.map((row) => row.id) } } });

        await tx.mediaAsset.deleteMany({ where: { id: { in: assets } } });
        await tx.user.deleteMany({ where: { id: { in: users } } });
      });
    } finally {
      await disconnectDatabase();
    }
  }
  assert.equal(passed, 9);
  console.log(`[CLIENT_MANAGEMENT] ${passed}/9 checks passed`);
}
void main().catch((error: unknown) => {
  console.error("[CLIENT_MANAGEMENT] FAIL", {
    completedChecks: passed,
    errorName: error instanceof Error ? error.name : "UnknownError",
    location:
      error instanceof Error
        ? error.stack?.match(/verify-page-clients\.ts:\d+:\d+/)?.[0]
        : undefined,
  });
  process.exitCode = 1;
});
