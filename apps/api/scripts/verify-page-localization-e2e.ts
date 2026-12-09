import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { spawn, type ChildProcess } from "node:child_process";
import { once } from "node:events";
import type { Server } from "node:http";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { fileURLToPath, URL } from "node:url";
import request from "supertest";
import {
  pageDetailResponseSchema,
  pageBlockResponseSchema,
  publicationReadinessResponseSchema,
} from "@corporate-web/contracts";
import { env } from "../src/config/env.js";
import { createApp } from "../src/app.js";
import { prisma, connectDatabase, disconnectDatabase } from "../src/lib/prisma.js";
import { hashPassword } from "../src/lib/password.js";
import { generateRefreshToken } from "../src/lib/refresh-token.js";
import { signAccessToken } from "../src/lib/jwt.js";

const apiOrigin = "http://127.0.0.1:4108";
const webOrigin = "http://127.0.0.1:3108";
const webDirectory = fileURLToPath(new URL("../../web/", import.meta.url));

let passed = 0;

function check(label: string) {
  passed++;
  console.log(`[LOCALIZATION_E2E] PASS: ${label}`);
}

function attribute(tag: string, name: string): string | undefined {
  return tag.match(new RegExp(`\\b${name}=["']([^"']*)["']`, "i"))?.[1];
}

function links(html: string, rel: string): string[] {
  return (html.match(/<link\b[^>]*>/gi) ?? []).filter((tag) => attribute(tag, "rel") === rel);
}

function assertMetadata(html: string, locale: "en" | "tr", enSlug: string, trSlug: string) {
  const canonical = links(html, "canonical");

  assert.equal(canonical.length, 1);
  assert.equal(
    attribute(canonical[0] ?? "", "href"),
    `${webOrigin}/${locale}/${locale === "en" ? enSlug : trSlug}`,
  );

  const alternates = Object.fromEntries(
    links(html, "alternate")
      .map((tag) => [attribute(tag, "hreflang"), attribute(tag, "href")])
      .filter(([language]) => language !== undefined),
  );

  assert.deepEqual(alternates, {
    en: `${webOrigin}/en/${enSlug}`,
    tr: `${webOrigin}/tr/${trSlug}`,
    "x-default": `${webOrigin}/en/${enSlug}`,
  });

  assert.match(html, new RegExp(`<html\\b[^>]*lang=["']${locale}["']`, "i"));
}

async function webGet(path: string) {
  const response = await fetch(`${webOrigin}${path}`, {
    redirect: "manual",
    cache: "no-store",
    signal: AbortSignal.timeout(15000),
  });

  return {
    status: response.status,
    html: await response.text(),
  };
}

async function waitForWeb(child: ChildProcess) {
  for (let attempt = 0; attempt < 60; attempt++) {
    if (child.exitCode !== null || child.signalCode !== null) {
      throw new Error("Next.js exited before readiness");
    }

    try {
      const response = await fetch(`${webOrigin}/en`, {
        signal: AbortSignal.timeout(1000),
      });

      await response.text();

      if (response.status === 200) return;
    } catch {
      // The child may still be starting.
    }

    await delay(500);
  }

  throw new Error("Next.js readiness check timed out");
}

async function stopWeb(child: ChildProcess) {
  if (child.exitCode !== null || child.signalCode !== null) return;

  const exited = once(child, "exit");

  child.kill("SIGTERM");

  const stopped = await Promise.race([exited.then(() => true), delay(5000).then(() => false)]);

  if (!stopped) {
    child.kill("SIGKILL");
    await exited;
  }
}

async function main() {
  const db = new URL(env.DATABASE_URL);
  const redis = new URL(env.REDIS_URL);

  const local = (url: URL) => ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);

  assert.ok(
    env.NODE_ENV !== "production" &&
      local(db) &&
      db.port === "5435" &&
      ["/corporate_web", "/corporate_web_test"].includes(db.pathname) &&
      local(redis) &&
      redis.port === "6382",
    "Local development infrastructure required",
  );

  assert.ok(
    process.env.PAGE_SMOKE_CSRF_KEY && env.AUTH_CSRF_SECRET === process.env.PAGE_SMOKE_CSRF_KEY,
    "Use the isolated HTTP smoke runner",
  );

  let server: Server | undefined;
  let web: ChildProcess | undefined;
  let userId: string | undefined;
  let pageId: string | undefined;

  const prefix = `localization-e2e-${randomUUID()}`;
  const enSlug = `${prefix}-en`;
  const trSlug = `${prefix}-tr`;

  const enTitle = "Localization E2E English";
  const trTitle = "Localization E2E Türkçe";

  const enSeo = "English E2E metadata";
  const trSeo = "Türkçe E2E metadata";

  try {
    await connectDatabase();

    const admin = await prisma.user.create({
      data: {
        email: `${randomUUID()}@example.invalid`,
        displayName: "Localization E2E fixture",
        passwordHash: await hashPassword(randomUUID()),
        role: "ADMIN",
      },
    });

    userId = admin.id;

    const token = generateRefreshToken();

    const session = await prisma.authSession.create({
      data: {
        userId: admin.id,
        refreshTokenHash: token.tokenHash,
        expiresAt: new Date(Date.now() + 600000),
      },
    });

    const access = await signAccessToken({
      userId: admin.id,
      sessionId: session.id,
      sessionExpiresAt: session.expiresAt,
    });

    const header = `Bearer ${access.token}`;
    const app = createApp();

    server = app.listen(4108, "127.0.0.1");
    await once(server, "listening");

    web = spawn(
      process.execPath,
      [
        join(webDirectory, "node_modules/next/dist/bin/next"),
        "start",
        "-H",
        "127.0.0.1",
        "-p",
        "3108",
      ],
      {
        cwd: webDirectory,
        stdio: "inherit",
        env: {
          ...process.env,
          NODE_ENV: "production",
          CMS_API_ORIGIN: apiOrigin,
          SITE_ORIGIN: webOrigin,
        },
      },
    );

    await once(web, "spawn");
    await waitForWeb(web);

    const routingTests = spawn(
      process.execPath,
      ["--test", join(webDirectory, "tests/i18n/routing.smoke.mjs")],
      {
        cwd: webDirectory,
        stdio: "inherit",
        env: {
          ...process.env,
          I18N_TEST_BASE_URL: webOrigin,
        },
      },
    );

    const [routingExit] = await once(routingTests, "exit");

    assert.equal(routingExit, 0);

    check("Production Next.js and API started");

    const post = (path: string, data: object = {}) =>
      request(app).post(path).set("Authorization", header).send(data);

    const get = (path: string) => request(app).get(path).set("Authorization", header);

    const created = await post("/api/v1/admin/pages", {
      title: enTitle,
      slug: enSlug,
      body: "English E2E page body.",
    });

    assert.equal(created.status, 201);

    const page = pageDetailResponseSchema.parse(created.body).data;
    pageId = page.id;

    const base = `/api/v1/admin/pages/${page.id}`;
    const enPath = `/en/${enSlug}`;
    const trPath = `/tr/${trSlug}`;

    assert.equal((await webGet(enPath)).status, 404);
    assert.equal((await webGet(trPath)).status, 404);
    assert.equal((await post(`${base}/publish`)).status, 409);

    check("Draft isolation and missing page translation protection");

    assert.equal(
      (
        await request(app)
          .patch(`${base}/seo`)
          .set("Authorization", header)
          .send({ seoTitle: enSeo })
      ).status,
      200,
    );

    assert.equal(
      (
        await post(`${base}/translations/tr`, {
          title: trTitle,
          slug: trSlug,
          body: "Türkçe E2E sayfa içeriği.",
          seoTitle: trSeo,
          seoDescription: null,
        })
      ).status,
      201,
    );

    function hero(title: string) {
      return {
        type: "HERO",
        schemaVersion: 1,
        data: {
          title,
          description: "",
          mediaId: null,
          button: null,
        },
      };
    }

    const blockResult = await post(`${base}/blocks`, hero("English E2E hero"));

    assert.equal(blockResult.status, 201);

    const block = pageBlockResponseSchema.parse(blockResult.body).data;

    const missing = publicationReadinessResponseSchema.parse(
      (await get(`${base}/publication-readiness`)).body,
    ).data;

    assert.equal(missing.canPublish, false);

    assert.equal(
      missing.locales.tr.blocks.find((item) => item.blockId === block.id)?.state,
      "MISSING",
    );

    assert.equal((await post(`${base}/publish`)).status, 409);

    check("Missing enabled block reported and publication rejected");

    assert.equal(
      (await post(`${base}/blocks/${block.id}/translations/tr`, hero("Türkçe E2E hero"))).status,
      201,
    );

    const ready = publicationReadinessResponseSchema.parse(
      (await get(`${base}/publication-readiness`)).body,
    ).data;

    assert.equal(ready.canPublish, true);

    assert.equal((await post(`${base}/publish`)).status, 200);

    check("Complete multilingual publication");

    const en = await webGet(enPath);
    const tr = await webGet(trPath);

    assert.equal(en.status, 200);
    assert.equal(tr.status, 200);

    assert.ok(en.html.includes(enTitle));
    assert.ok(en.html.includes("English E2E hero"));
    assert.ok(!en.html.includes("Türkçe E2E hero"));

    assert.ok(tr.html.includes(trTitle));
    assert.ok(tr.html.includes("Türkçe E2E hero"));
    assert.ok(!tr.html.includes("English E2E hero"));

    check("Localized content rendered without cross-language fallback");

    assertMetadata(en.html, "en", enSlug, trSlug);
    assertMetadata(tr.html, "tr", enSlug, trSlug);

    assert.ok(en.html.includes(`<title>${enSeo}</title>`));
    assert.ok(tr.html.includes(`<title>${trSeo}</title>`));

    check("Localized SEO title, canonical, hreflang and HTML lang");

    assert.ok(en.html.includes(`href="${trPath}"`));
    assert.ok(tr.html.includes(`href="${enPath}"`));

    assert.equal((await webGet(`/en/${trSlug}`)).status, 404);

    assert.equal((await webGet(`/tr/${enSlug}`)).status, 404);

    check("Localized language links and exact slug isolation");

    assert.equal((await post(`${base}/unpublish`)).status, 200);
    assert.equal((await webGet(enPath)).status, 404);
    assert.equal((await webGet(trPath)).status, 404);

    check("Unpublish removes public access without rebuilding");

    const removed = await request(app).delete(base).set("Authorization", header);

    assert.equal(removed.status, 204);

    assert.equal(
      await prisma.pageTranslation.count({
        where: { pageId: page.id },
      }),
      0,
    );

    assert.equal(
      await prisma.pageBlockTranslation.count({
        where: { blockId: block.id },
      }),
      0,
    );

    check("Page deletion cascades localized content");
  } finally {
    try {
      if (web?.pid) await stopWeb(web);

      if (server?.listening) {
        server.closeAllConnections();

        await new Promise<void>((resolve) => {
          server?.close(() => resolve());
        });
      }
    } finally {
      try {
        if (pageId) {
          await prisma.page.deleteMany({
            where: { id: pageId, slug: enSlug },
          });
        }

        if (userId) {
          await prisma.user.deleteMany({
            where: { id: userId },
          });
        }
      } finally {
        await disconnectDatabase();
      }
    }
  }

  assert.equal(passed, 9);
  console.log(`[LOCALIZATION_E2E] ${passed}/9 checks passed`);
}

void main().catch((error: unknown) => {
  console.error("[LOCALIZATION_E2E] FAIL", {
    completedChecks: passed,
    errorName: error instanceof Error ? error.name : "UnknownError",
    location:
      error instanceof Error
        ? error.stack?.match(/verify-page-localization-e2e\.ts:\d+:\d+/)?.[0]
        : undefined,
  });

  process.exitCode = 1;
});
