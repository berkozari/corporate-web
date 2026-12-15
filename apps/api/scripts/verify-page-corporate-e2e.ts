import assert from "node:assert/strict";
import { spawn, type ChildProcess } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import sharp from "sharp";
import { assertLocalStorage, parseStorageConfig } from "../src/config/storage.schema.js";
import { createS3Storage } from "../src/lib/storage/s3-storage.js";
import { createVariantIdentity } from "../src/modules/media/image-variants.js";
import {
  blockMediaOwnerKey,
  translatedBlockMediaOwnerKey,
} from "../src/modules/page-builder/block-media.js";
import { once } from "node:events";
import { createServer, type Server } from "node:http";
import { createRequire } from "node:module";
import { resolve } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import request from "supertest";
import {
  serviceDetailResponseSchema,
  faqDetailResponseSchema,
  revisionResponseSchema,
  previewIssueResponseSchema,
  revisionPreviewResponseSchema,
  publicPageResponseSchema,
  corporateEditorialBatchResponseSchema,
} from "@corporate-web/contracts";
import { env } from "../src/config/env.js";
import { createApp } from "../src/app.js";
import { prisma, connectDatabase, disconnectDatabase } from "../src/lib/prisma.js";
import { generateRefreshToken } from "../src/lib/refresh-token.js";
import { signAccessToken } from "../src/lib/jwt.js";
import { hashPassword } from "../src/lib/password.js";
import { createMediaIdentity } from "../src/modules/media/media-domain.js";
import { requestMediaDeletion } from "../src/modules/media/media-deletion.js";

let passed = 0;
function check(label: string) {
  console.log(`[CORPORATE_E2E] PASS ${++passed}: ${label}`);
}
async function stop(child: ChildProcess) {
  if (child.exitCode !== null || child.signalCode !== null || !child.pid) return;
  const closed = once(child, "exit");
  child.kill("SIGTERM");
  await Promise.race([closed, delay(3000)]);
  if (child.exitCode === null && child.signalCode === null) {
    child.kill("SIGKILL");
    await closed;
  }
}
async function main() {
  const db = new URL(env.DATABASE_URL),
    redis = new URL(env.REDIS_URL);
  const local = (url: URL) => ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
  assert.ok(
    env.NODE_ENV !== "production" &&
      local(db) &&
      db.port === "5435" &&
      ["/corporate_web", "/corporate_web_test"].includes(db.pathname) &&
      local(redis) &&
      redis.port === "6382",
    "Local infrastructure only",
  );
  assert.ok(
    process.env.PAGE_SMOKE_CSRF_KEY && env.AUTH_CSRF_SECRET === process.env.PAGE_SMOKE_CSRF_KEY,
    "Use isolated runner",
  );
  const run = randomUUID(),
    pageId = randomUUID(),
    media = createMediaIdentity(),
    users: string[] = [];
  const slug = `corporate-e2e-${run}`,
    serviceSlug = `${slug}-service`;
  const marker = (kind: string, locale: string) => `CORP-${kind}-${locale}-${run}`;
  const locales = ["en", "tr"] as const;
  let api: Server | undefined, web: ChildProcess | undefined;
  const webOrigin = "http://127.0.0.1:3110";
  const storageConfig = parseStorageConfig();
  assertLocalStorage(storageConfig);
  const storage = createS3Storage(storageConfig);
  const variant = createVariantIdentity(media.id);
  const bytes = await sharp({ create: { width: 8, height: 8, channels: 3, background: "#2563eb" } })
    .webp()
    .toBuffer();
  const digest = createHash("sha256").update(bytes).digest("hex");
  let attempted = false;
  try {
    await connectDatabase();
    const passwordHash = await hashPassword(randomUUID());
    async function actor() {
      const u = await prisma.user.create({
        data: {
          email: `${randomUUID()}@example.invalid`,
          displayName: "Corporate E2E",
          passwordHash,
          role: "ADMIN",
        },
      });
      users.push(u.id);
      const refresh = generateRefreshToken();
      const session = await prisma.authSession.create({
        data: {
          userId: u.id,
          refreshTokenHash: refresh.tokenHash,
          expiresAt: new Date(Date.now() + 600000),
        },
      });
      const access = await signAccessToken({
        userId: u.id,
        sessionId: session.id,
        sessionExpiresAt: session.expiresAt,
      });
      return { id: u.id, auth: `Bearer ${access.token}` };
    }
    const admin = await actor(),
      reviewer = await actor();
    await prisma.page.create({
      data: {
        id: pageId,
        title: marker("baseline", "en"),
        slug,
        body: "Original",
        status: "PUBLISHED",
        publishedAt: new Date(),
        createdById: admin.id,
        updatedById: admin.id,
        translations: {
          create: {
            locale: "tr",
            title: marker("baseline", "tr"),
            slug: `${slug}-tr`,
            body: "Orijinal",
          },
        },
      },
    });
    // A real processed variant in the isolated private bucket; no original is served.
    await storage.checkBucket();
    attempted = true;
    await storage.put(variant.storageKey, bytes, "image/webp");
    await prisma.mediaAsset.create({
      data: {
        ...media,
        originalFilename: "fixture.png",
        kind: "IMAGE",
        expectedMimeType: "image/png",
        expectedSizeBytes: 8n,
        uploadExpiresAt: new Date(Date.now() + 600000),
        status: "READY",
        mimeType: "image/png",
        sizeBytes: 8n,
        checksumSha256: "a".repeat(64),
        width: 1,
        height: 1,
      },
    });
    await prisma.mediaVariant.create({
      data: {
        ...variant,
        kind: "MEDIUM",
        mimeType: "image/webp",
        width: 8,
        height: 8,
        sizeBytes: BigInt(bytes.length),
        checksumSha256: digest,
      },
    });
    api = createApp().listen(0, "127.0.0.1");
    await once(api, "listening");
    const address = api.address();
    assert.ok(address && typeof address !== "string");
    const apiOrigin = `http://127.0.0.1:${address.port}`;
    const http = request(apiOrigin);
    const post = (path: string, body: object, auth = admin.auth) =>
      http.post(path).set("Authorization", auth).send(body);
    const patch = (path: string, body: object) =>
      http.patch(path).set("Authorization", admin.auth).send(body);
    const put = (path: string, body: object) =>
      http.put(path).set("Authorization", admin.auth).send(body);
    const del = (path: string) => http.delete(path).set("Authorization", admin.auth);
    const serviceBase = "/api/v1/admin/services",
      faqBase = "/api/v1/admin/faqs";
    const created = await post(serviceBase, {
      title: marker("service", "en"),
      slug: serviceSlug,
      summary: "English summary",
    });
    assert.equal(created.status, 201);
    const service = serviceDetailResponseSchema.parse(created.body).data,
      servicePath = `${serviceBase}/${service.id}`;
    const faqCreated = await post(faqBase, {
      question: marker("faq", "en"),
      answer: "English answer",
      isVisible: true,
    });
    assert.equal(faqCreated.status, 201);
    const faq = faqDetailResponseSchema.parse(faqCreated.body).data,
      faqPath = `${faqBase}/${faq.id}`;
    assert.equal(
      (
        await put(`${faqPath}/translations/tr`, {
          locale: "tr",
          question: marker("faq", "tr"),
          answer: "Turkish answer",
        })
      ).status,
      200,
    );
    const expected = {
      position: service.position,
      isVisible: service.isVisible,
      isFeatured: service.isFeatured,
    };
    const batch = {
      items: [
        { id: service.id, expected, next: { position: 10, isVisible: true, isFeatured: true } },
      ],
    };
    const batchResponse = await patch(`${serviceBase}/editorial-batch`, batch);
    assert.equal(batchResponse.status, 200);
    assert.equal(corporateEditorialBatchResponseSchema.parse(batchResponse.body).data.updated, 1);
    assert.equal((await patch(`${serviceBase}/editorial-batch`, batch)).status, 409);
    assert.equal((await patch(`${servicePath}/media`, { coverMediaId: media.id })).status, 200);
    check("Admin CRUD, editorial batch and stale-state protection over real HTTP");

    const webDir = resolve(process.cwd(), "../web");
    const next = createRequire(resolve(webDir, "package.json")).resolve("next/dist/bin/next");
    const probe = createServer();
    probe.listen(3110, "127.0.0.1");
    await once(probe, "listening");
    await new Promise<void>((done, reject) =>
      probe.close((error) => (error ? reject(error) : done())),
    );
    web = spawn(process.execPath, [next, "start", "--hostname", "127.0.0.1", "--port", "3110"], {
      cwd: webDir,
      env: {
        ...process.env,
        NODE_ENV: "production",
        CMS_API_ORIGIN: apiOrigin,
        SITE_ORIGIN: webOrigin,
      },
      stdio: "ignore",
    });
    let spawnFailed = false;
    web.on("error", () => {
      spawnFailed = true;
    });
    const publicPath = (locale: "en" | "tr") =>
      `${locale}/${locale === "en" ? slug : `${slug}-tr`}`;
    const get = (locale: "en" | "tr") =>
      fetch(`${webOrigin}/${publicPath(locale)}`, {
        cache: "no-store",
        redirect: "manual",
        signal: AbortSignal.timeout(10000),
      });
    const deadline = Date.now() + 45000;
    let ready = false;
    while (
      Date.now() < deadline &&
      !spawnFailed &&
      web.exitCode === null &&
      web.signalCode === null
    ) {
      try {
        const res = await get("en");
        if (res.status === 200 && (await res.text()).includes(marker("baseline", "en"))) {
          ready = true;
          break;
        }
      } catch {
        /* startup */
      }
      await delay(250);
    }
    assert.ok(ready, "Next production server did not render isolated fixture");
    const mediaPath = (locale: "en" | "tr", id = media.id) =>
      `/api/public-media/${publicPath(locale)}/${id}`;
    async function imageResponse(locale: "en" | "tr", published: boolean) {
      for (const url of [
        webOrigin + mediaPath(locale),
        `${apiOrigin}/api/v1/public/pages/${publicPath(locale)}/media/${media.id}`,
      ]) {
        const image = await fetch(url, {
          cache: "no-store",
          redirect: "error",
          signal: AbortSignal.timeout(20000),
        });
        assert.equal(image.status, published ? 200 : 404);
        assert.match(image.headers.get("cache-control") ?? "", /no-store/);
        if (published) {
          assert.equal(image.headers.get("content-type"), "image/webp");
          assert.deepEqual(Buffer.from(await image.arrayBuffer()), bytes);
        } else await image.body?.cancel();
      }
    }
    async function live(imported: boolean) {
      for (const locale of locales) {
        const res = await get(locale);
        assert.equal(res.status, 200);
        const html = await res.text();
        assert.ok(html.includes(marker("baseline", locale)));
        for (const kind of ["service", "faq"]) {
          assert.equal(
            html.includes(marker(kind, locale)),
            imported,
            `Unexpected ${kind} ${locale} HTML`,
          );
          assert.ok(!html.includes(marker(kind, locale === "en" ? "tr" : "en")));
        }
        assert.ok(!html.includes(marker("changed", "en")));
        const response = await http.get(`/api/v1/public/pages/${publicPath(locale)}`);
        assert.equal(response.status, 200);
        const page = publicPageResponseSchema.parse(response.body).data;
        assert.equal(page.blocks.length, imported ? 4 : 0);
        await imageResponse(locale, imported);
        const unknown = await fetch(webOrigin + mediaPath(locale, randomUUID()), {
          cache: "no-store",
        });
        assert.equal(unknown.status, 404);
        await unknown.body?.cancel();
        if (imported) {
          assert.ok(html.includes(`src="${mediaPath(locale)}"`));
          assert.ok(html.includes(`alt="${marker("service", locale)}"`));
          assert.ok(html.includes(`alt="${marker("gallery", locale)}"`));
        }
        if (imported)
          assert.ok(
            page.blocks.some(
              (block) =>
                block.type === "IMAGE" &&
                block.data.mediaId === media.id &&
                block.data.altText === marker("service", locale),
            ),
          );
      }
    }
    await live(false);
    check("Production Next baseline in both locales; no unpublished corporate content");
    const base = `/api/v1/admin/pages/${pageId}/revisions`,
      working = `${base}/working`;
    const parse = (r: { status: number; body: unknown }, status = 200) => {
      assert.equal(r.status, status);
      return revisionResponseSchema.parse(r.body).data;
    };
    let current = parse(await post(working, {}), 201);
    const input = () => ({ revisionId: current.id, expectedVersion: current.lockVersion });
    const importBody = () => ({
      ...input(),
      kind: "services",
      ids: [service.id],
      featuredOnly: true,
    });
    assert.equal((await post(`${working}/import-corporate`, importBody())).status, 409);
    assert.equal(
      parse(await http.get(working).set("Authorization", admin.auth)).lockVersion,
      current.lockVersion,
    );
    assert.equal(
      (
        await put(`${servicePath}/translations/tr`, {
          locale: "tr",
          title: marker("service", "tr"),
          slug: `${serviceSlug}-tr`,
          summary: "Turkish summary",
        })
      ).status,
      200,
    );
    const stale = importBody();
    current = parse(await post(`${working}/import-corporate`, stale));
    assert.equal((await post(`${working}/import-corporate`, stale)).status, 409);
    current = parse(
      await post(`${working}/import-corporate`, {
        ...input(),
        kind: "faqs",
        ids: [faq.id],
        featuredOnly: false,
      }),
    );
    assert.equal(current.snapshot.blocks.length, 3);
    assert.equal(current.snapshot.blocks.filter((block) => block.type === "FAQ").length, 1);
    const galleryId = randomUUID();
    const gallery = (locale: "en" | "tr") => ({
      columns: 2,
      images: [{ mediaId: media.id, altText: marker("gallery", locale), caption: "" }],
    });
    current = parse(
      await put(working, {
        ...input(),
        snapshot: {
          ...current.snapshot,
          blocks: [
            ...current.snapshot.blocks,
            {
              sourceBlockId: galleryId,
              type: "GALLERY",
              position: 3,
              schemaVersion: 1,
              isEnabled: true,
              data: gallery("en"),
              translations: [{ locale: "tr", schemaVersion: 1, data: gallery("tr") }],
            },
          ],
          mediaReferences: [
            ...current.snapshot.mediaReferences,
            { ownerKey: blockMediaOwnerKey(pageId, galleryId), mediaAssetId: media.id },
            {
              ownerKey: translatedBlockMediaOwnerKey(pageId, galleryId, "tr"),
              mediaAssetId: media.id,
            },
          ],
        },
      }),
    );
    await live(false);
    check("Missing translation rejection, stale import and bilingual snapshot isolation");
    for (const locale of locales) {
      const issued = await post(`${working}/preview-tokens`, {
        ...input(),
        locale,
        ttlSeconds: 300,
      });
      assert.equal(issued.status, 201);
      const grant = previewIssueResponseSchema.parse(issued.body).data;
      const response = await fetch(`${webOrigin}/api/draft-preview`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token: grant.token, locale }),
        cache: "no-store",
        signal: AbortSignal.timeout(10000),
      });
      assert.equal(response.status, 200);
      assert.match(response.headers.get("cache-control") ?? "", /no-store/);
      assert.match(response.headers.get("x-robots-tag") ?? "", /noindex/);
      const preview = revisionPreviewResponseSchema.parse(await response.json()).data;
      assert.equal(preview.locale, locale);
      const serialized = JSON.stringify(preview);
      assert.ok(
        serialized.includes(marker("service", locale)) &&
          serialized.includes(marker("faq", locale)),
      );
      assert.ok(!serialized.includes(marker("service", locale === "en" ? "tr" : "en")));
    }
    assert.equal((await post(`${working}/publish`, input())).status, 409);
    check("Next preview proxy, locale isolation and approval gate");
    assert.equal((await patch(`${servicePath}/media`, { coverMediaId: null })).status, 200);
    assert.equal(
      await prisma.mediaReference.count({
        where: { ownerKey: `page:${pageId}:revision:${current.id}`, mediaAssetId: media.id },
      }),
      1,
    );
    await assert.rejects(() => requestMediaDeletion(media.id), { code: "MEDIA_IN_USE" });
    assert.equal(
      (
        await patch(servicePath, {
          title: marker("changed", "en"),
          isVisible: false,
          isFeatured: false,
        })
      ).status,
      200,
    );
    const transition = async (action: string) => {
      current = parse(await post(`${working}/transition`, { ...input(), action }, reviewer.auth));
    };
    await transition("SUBMIT_FOR_REVIEW");
    await transition("APPROVE");
    await live(false);
    check("Source edits and media detach do not change reviewed snapshot");
    current = parse(await post(`${working}/publish`, input()));
    assert.equal(current.state, "PUBLISHED");
    await live(true);
    check(
      "Approved EN/TR HTML contains IMAGE/GALLERY and both HTTP paths serve verified WebP bytes",
    );
    assert.equal((await del(servicePath)).status, 204);
    assert.equal((await del(faqPath)).status, 204);
    await live(true);
    await assert.rejects(() => requestMediaDeletion(media.id), { code: "MEDIA_IN_USE" });
    check("Source deletion does not affect public HTML or media retention");
    const unpublished = await post(`${base}/published/unpublish`, {
      ...input(),
      note: "Corporate E2E unpublish",
    });
    assert.equal(unpublished.status, 200);
    for (const locale of locales) {
      assert.equal((await http.get(`/api/v1/public/pages/${publicPath(locale)}`)).status, 404);
      assert.equal((await get(locale)).status, 404);
      await imageResponse(locale, false);
    }
    await assert.rejects(() => requestMediaDeletion(media.id), { code: "MEDIA_IN_USE" });
    check("Unpublish removes both public routes but retains historical media pins");
  } finally {
    try {
      if (web) await stop(web);
    } finally {
      try {
        if (api) {
          const server = api;
          await new Promise<void>((done) => {
            server.close(() => done());
            server.closeAllConnections();
          });
        }
      } finally {
        try {
          await prisma.$transaction(async (tx) => {
            const sources = await tx.service.findMany({
              where: { slug: serviceSlug },
              select: { id: true },
            });
            await tx.mediaReference.deleteMany({
              where: {
                OR: [
                  { ownerKey: { startsWith: `page:${pageId}:` } },
                  ...sources.map(({ id }) => ({ ownerKey: `corporate:service:${id}:cover` })),
                ],
              },
            });
            await tx.page.deleteMany({ where: { id: pageId } });
            await tx.service.deleteMany({ where: { slug: serviceSlug } });
            await tx.faq.deleteMany({ where: { question: marker("faq", "en") } });
            await tx.mediaVariant.deleteMany({ where: { id: variant.id, mediaAssetId: media.id } });
            await tx.mediaAsset.deleteMany({ where: { id: media.id } });
            await tx.user.deleteMany({ where: { id: { in: users } } });
          });
        } finally {
          try {
            if (attempted) await storage.delete(variant.storageKey);
          } finally {
            storage.close();
            await disconnectDatabase();
          }
        }
      }
    }
  }
  assert.equal(passed, 8);
  console.log(`[CORPORATE_E2E] ${passed}/8 checks passed`);
}
void main().catch((error: unknown) => {
  console.error("[CORPORATE_E2E] FAIL", {
    completedChecks: passed,
    errorName: error instanceof Error ? error.name : "UnknownError",
    location:
      error instanceof Error
        ? error.stack?.match(/verify-page-corporate-e2e\.ts:\d+:\d+/)?.[0]
        : undefined,
    ...(error instanceof assert.AssertionError &&
    typeof error.actual === "number" &&
    typeof error.expected === "number"
      ? { actual: error.actual, expected: error.expected }
      : {}),
  });
  process.exitCode = 1;
});
