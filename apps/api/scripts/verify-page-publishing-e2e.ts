import assert from "node:assert/strict";
import { spawn, type ChildProcess } from "node:child_process";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { createServer, type Server } from "node:http";
import { createRequire } from "node:module";
import { resolve } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import request from "supertest";
import {
  revisionResponseSchema,
  previewIssueResponseSchema,
  revisionPreviewResponseSchema,
  revisionArchiveResponseSchema,
  revisionHistoryResponseSchema,
  revisionUnpublishResponseSchema,
} from "@corporate-web/contracts";
import { env } from "../src/config/env.js";
import { createApp } from "../src/app.js";
import { prisma, connectDatabase, disconnectDatabase } from "../src/lib/prisma.js";
import { generateRefreshToken } from "../src/lib/refresh-token.js";
import { signAccessToken } from "../src/lib/jwt.js";
import { hashPassword } from "../src/lib/password.js";
import {
  createPublicationQueue,
  createPublicationWorker,
  dispatchScheduledRevisions,
} from "../src/modules/publishing/publication-queue.js";

let passed = 0;
function check(label: string) {
  console.log(`[PUBLISHING_E2E] PASS ${++passed}: ${label}`);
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
  const users: string[] = [],
    pages: string[] = [];
  let api: Server | undefined, web: ChildProcess | undefined;
  let queue: ReturnType<typeof createPublicationQueue> | undefined;
  let worker: ReturnType<typeof createPublicationWorker> | undefined;
  const webOrigin = "http://127.0.0.1:3109";
  const unique = randomUUID();
  const slug = `publishing-e2e-${unique}`;
  const marker = (locale: string, version: number) => `E2E-${locale}-${version}-${unique}`;
  try {
    await connectDatabase();
    const user = await prisma.user.create({
      data: {
        email: `${unique}@example.invalid`,
        displayName: "Publishing E2E",
        passwordHash: await hashPassword(randomUUID()),
        role: "ADMIN",
      },
    });
    users.push(user.id);
    const refresh = generateRefreshToken();
    const session = await prisma.authSession.create({
      data: {
        userId: user.id,
        refreshTokenHash: refresh.tokenHash,
        expiresAt: new Date(Date.now() + 600000),
      },
    });
    const access = await signAccessToken({
      userId: user.id,
      sessionId: session.id,
      sessionExpiresAt: session.expiresAt,
    });
    const auth = `Bearer ${access.token}`;
    const page = await prisma.page.create({
      data: {
        title: marker("en", 1),
        slug,
        body: "Original",
        status: "PUBLISHED",
        publishedAt: new Date(),
        createdById: user.id,
        updatedById: user.id,
      },
    });
    pages.push(page.id);
    await prisma.pageTranslation.create({
      data: {
        pageId: page.id,
        locale: "tr",
        title: marker("tr", 1),
        slug: `${slug}-tr`,
        body: "Orijinal",
      },
    });
    api = createApp().listen(0, "127.0.0.1");
    await once(api, "listening");
    const address = api.address();
    assert.ok(address && typeof address !== "string");
    const apiOrigin = `http://127.0.0.1:${address.port}`;
    const webDir = resolve(process.cwd(), "../web");
    const next = createRequire(resolve(webDir, "package.json")).resolve("next/dist/bin/next");
    // A free port is required; never accept an unrelated server's response.
    const probe = createServer();
    probe.listen(3109, "127.0.0.1");
    await once(probe, "listening");
    await new Promise<void>((done, reject) =>
      probe.close((error) => (error ? reject(error) : done())),
    );
    web = spawn(process.execPath, [next, "start", "--hostname", "127.0.0.1", "--port", "3109"], {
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
    const url = (locale: "en" | "tr") =>
      `${webOrigin}/${locale}/${locale === "en" ? slug : `${slug}-tr`}`;
    const get = (target: string) =>
      fetch(target, { cache: "no-store", redirect: "manual", signal: AbortSignal.timeout(10000) });
    const readyDeadline = Date.now() + 45000;
    let ready = false;
    while (
      Date.now() < readyDeadline &&
      !spawnFailed &&
      web.exitCode === null &&
      web.signalCode === null
    ) {
      try {
        const res = await get(url("en"));
        if (res.status === 200 && (await res.text()).includes(marker("en", 1))) {
          ready = true;
          break;
        }
      } catch {
        /* wait for startup */
      }
      await delay(250);
    }
    assert.ok(ready, "Next production server did not render the isolated fixture");
    const live = async (version: number) => {
      for (const locale of ["en", "tr"] as const) {
        const res = await get(url(locale));
        assert.equal(res.status, 200);
        const html = await res.text();
        assert.ok(
          html.includes(marker(locale, version)),
          `Missing live ${locale} version ${version}`,
        );
        for (const other of [1, 2, 3])
          if (other !== version)
            assert.ok(!html.includes(marker(locale, other)), "Unexpected old or private content");
      }
    };
    const base = `/api/v1/admin/pages/${page.id}/revisions`;
    const working = `${base}/working`;
    const post = (path: string, body: object) =>
      request(apiOrigin).post(path).set("Authorization", auth).send(body);
    const parse = (r: { status: number; body: unknown }, status = 200) => {
      assert.equal(r.status, status);
      return revisionResponseSchema.parse(r.body).data;
    };
    await live(1);
    check("Production Next.js renders both live locales over real HTTP");
    let current = parse(await post(working, {}), 201);
    const input = () => ({ revisionId: current.id, expectedVersion: current.lockVersion });
    const save = async (version: number) => {
      const old = input();
      const snapshot = {
        ...current.snapshot,
        page: {
          ...current.snapshot.page,
          title: marker("en", version),
          seoTitle: marker("en", version),
        },
        translations: current.snapshot.translations.map((t) => ({
          ...t,
          title: marker("tr", version),
          seoTitle: marker("tr", version),
        })),
      };
      const send = () =>
        request(apiOrigin)
          .put(working)
          .set("Authorization", auth)
          .send({ ...old, snapshot });
      current = parse(await send());
      assert.equal((await send()).status, 409);
    };
    const transition = async (action: string) => {
      current = parse(await post(`${working}/transition`, { ...input(), action }));
    };
    const approve = async () => {
      await transition("SUBMIT_FOR_REVIEW");
      await transition("APPROVE");
    };
    await save(2);
    await live(1);
    assert.equal((await post(`${working}/publish`, input())).status, 409);
    check("Draft isolation, stale version and approval gate");
    const issue = async (locale: "en" | "tr") => {
      const r = await post(`${working}/preview-tokens`, { ...input(), locale, ttlSeconds: 300 });
      assert.equal(r.status, 201);
      return previewIssueResponseSchema.parse(r.body).data;
    };
    const resolvePreview = (token: string, locale: string) =>
      fetch(`${webOrigin}/api/draft-preview`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token, locale }),
        cache: "no-store",
        signal: AbortSignal.timeout(10000),
      });
    const en = await issue("en"),
      tr = await issue("tr");
    for (const [grant, locale] of [
      [en, "en"],
      [tr, "tr"],
    ] as const) {
      const res = await resolvePreview(grant.token, locale);
      assert.equal(res.status, 200);
      assert.match(res.headers.get("cache-control") ?? "", /no-store/);
      assert.match(res.headers.get("x-robots-tag") ?? "", /noindex/);
      const parsed = revisionPreviewResponseSchema.safeParse(await res.json());
      assert.ok(parsed.success, "Invalid preview contract");
      assert.equal(parsed.data.data.locale, locale);
      assert.equal(parsed.data.data.page.title, marker(locale, 2));
    }
    assert.equal((await resolvePreview(en.token, "tr")).status, 404);
    assert.equal(
      (
        await request(apiOrigin)
          .delete(`${working}/preview-tokens/${en.id}`)
          .set("Authorization", auth)
      ).status,
      204,
    );
    assert.equal((await resolvePreview(en.token, "en")).status, 404);
    await live(1);
    check("Next preview proxy, exact locale, no-store and revocation");
    await approve();
    assert.equal((await resolvePreview(tr.token, "tr")).status, 404);
    current = parse(await post(`${working}/publish`, input()));
    const first = current;
    await live(2);
    check("Atomic publication and fresh production HTML without cache purge");
    current = parse(await post(working, {}), 201);
    await save(3);
    await approve();
    current = parse(
      await post(`${working}/schedule`, {
        ...input(),
        scheduledAt: new Date(Date.now() + 60000).toISOString(),
      }),
    );
    queue = createPublicationQueue(env.REDIS_URL, `publishing-e2e-${unique}`);
    await queue.waitUntilReady();
    assert.equal((await dispatchScheduledRevisions(queue, [page.id])).count, 1);
    current = parse(await post(`${working}/cancel-schedule`, input()));
    current = parse(
      await post(`${working}/schedule`, {
        ...input(),
        scheduledAt: new Date(Date.now() + 7000).toISOString(),
      }),
    );
    assert.equal((await dispatchScheduledRevisions(queue, [page.id])).count, 1);
    await live(2);
    worker = createPublicationWorker(env.REDIS_URL, `publishing-e2e-${unique}`);
    const deadline = Date.now() + 45000;
    let row = await prisma.pageRevision.findUniqueOrThrow({ where: { id: current.id } });
    while (row.state !== "PUBLISHED" && Date.now() < deadline) {
      await delay(250);
      row = await prisma.pageRevision.findUniqueOrThrow({ where: { id: current.id } });
    }
    assert.equal(row.state, "PUBLISHED");
    assert.equal(
      await prisma.publicationEvent.count({
        where: { revisionId: current.id, action: "EXECUTE_SCHEDULE" },
      }),
      1,
    );
    await live(3);
    check("Outbox, cancellation, delayed BullMQ execution and public projection");
    current = parse(
      await post(`${base}/restore`, { sourceRevisionId: first.id, note: "E2E restore" }),
      201,
    );
    await live(3);
    await approve();
    current = parse(await post(`${working}/publish`, input()));
    const restored = current;
    await live(2);
    check("Restore as draft, approval and republish");
    current = parse(await post(working, {}), 201);
    const archived = await post(`${working}/archive`, { ...input(), note: "E2E archive" });
    assert.equal(archived.status, 200);
    assert.ok(revisionArchiveResponseSchema.parse(archived.body).data.archivedAt);
    const history = await request(apiOrigin).get(`${base}/history`).set("Authorization", auth);
    assert.equal(history.status, 200);
    assert.ok(
      revisionHistoryResponseSchema
        .parse(history.body)
        .data.items.some((item) => item.id === current.id && item.archivedAt),
    );
    await live(2);
    check("Archived draft stays in history without changing live content");
    const unpublished = await post(`${base}/published/unpublish`, {
      revisionId: restored.id,
      expectedVersion: restored.lockVersion,
      note: "E2E unpublish",
    });
    assert.equal(unpublished.status, 200);
    assert.equal(revisionUnpublishResponseSchema.parse(unpublished.body).data.status, "DRAFT");
    for (const locale of ["en", "tr"] as const) {
      const res = await get(url(locale));
      assert.equal(res.status, 404);
      assert.ok(!(await res.text()).includes(marker(locale, 2)));
    }
    check("Unpublish removes both real public routes");
  } finally {
    // Stop consumers before deleting only the fixtures owned by this run.
    try {
      if (worker) await worker.close();
      if (queue) {
        try {
          await queue.obliterate({ force: true });
        } finally {
          await queue.close();
        }
      }
    } finally {
      try {
        if (web) await stop(web);
        if (api) {
          const server = api;
          await new Promise<void>((done) => {
            server.close(() => done());
            server.closeAllConnections();
          });
        }
      } finally {
        try {
          for (const id of pages)
            await prisma.$transaction(async (tx) => {
              await tx.mediaReference.deleteMany({
                where: { ownerKey: { startsWith: `page:${id}:` } },
              });
              await tx.page.deleteMany({ where: { id } });
            });
          if (users.length) await prisma.user.deleteMany({ where: { id: { in: users } } });
        } finally {
          await disconnectDatabase();
        }
      }
    }
  }
  assert.equal(passed, 8);
  console.log(`[PUBLISHING_E2E] ${passed}/8 checks passed`);
}
void main().catch((error: unknown) => {
  console.error("[PUBLISHING_E2E] FAIL", {
    completedChecks: passed,
    errorName: error instanceof Error ? error.name : "UnknownError",
    location:
      error instanceof Error
        ? error.stack?.match(/verify-page-publishing-e2e\.ts:\d+:\d+/)?.[0]
        : undefined,
  });
  process.exitCode = 1;
});
