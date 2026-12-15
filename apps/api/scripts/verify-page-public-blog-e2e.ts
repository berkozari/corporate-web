import assert from "node:assert/strict";
import { spawn, type ChildProcess } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import { once } from "node:events";
import { createServer, type Server } from "node:http";
import { createRequire } from "node:module";
import { resolve } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import sharp from "sharp";
import {
  publicBlogListResponseSchema,
  publicBlogDetailResponseSchema,
  rankedContentSearchResponseSchema,
} from "@corporate-web/contracts";
import { env } from "../src/config/env.js";
import { assertLocalStorage, parseStorageConfig } from "../src/config/storage.schema.js";
import { createApp } from "../src/app.js";
import { prisma, connectDatabase, disconnectDatabase } from "../src/lib/prisma.js";
import { createS3Storage } from "../src/lib/storage/s3-storage.js";
import { createMediaIdentity } from "../src/modules/media/media-domain.js";
import { createVariantIdentity } from "../src/modules/media/image-variants.js";
import { BlogPublicationService } from "../src/modules/blog/blog-publication.service.js";
import {
  blogPostMediaKey,
  blogAuthorMediaKey,
  replaceBlogMedia,
} from "../src/modules/blog/blog-media.js";
import { requestMediaDeletion } from "../src/modules/media/media-deletion.js";
let passed = 0;
const check = (label: string) => console.log(`[PUBLIC_BLOG_E2E] PASS ${++passed}: ${label}`);
const doc = (text: string) => ({
  type: "doc",
  content: [{ type: "paragraph", content: [{ type: "text", text }] }],
});
async function stop(child: ChildProcess) {
  if (!child.pid || child.exitCode !== null || child.signalCode !== null) return;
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
  );
  assert.ok(
    process.env.PAGE_SMOKE_CSRF_KEY && env.AUTH_CSRF_SECRET === process.env.PAGE_SMOKE_CSRF_KEY,
  );
  const marker = `blogpublic${randomUUID()
    .replaceAll("-", "")
    .replace(/\d/g, (digit) => String.fromCharCode(103 + Number(digit)))}`;
  const slug = `${marker}-article`,
    actor = randomUUID();
  const media = createMediaIdentity(),
    variant = createVariantIdentity(media.id);
  const config = parseStorageConfig();
  assertLocalStorage(config);
  const bytes = await sharp({ create: { width: 8, height: 8, channels: 3, background: "#2563eb" } })
    .webp()
    .toBuffer();
  const storage = createS3Storage(config);
  let attempted = false,
    api: Server | undefined,
    web: ChildProcess | undefined,
    authorId: string | undefined,
    categoryId: string | undefined,
    tagId: string | undefined;
  const posts: string[] = [];
  const webOrigin = "http://127.0.0.1:3111";
  try {
    await connectDatabase();
    await storage.checkBucket();
    attempted = true;
    await storage.put(variant.storageKey, bytes, "image/webp");
    await prisma.mediaAsset.create({
      data: {
        ...media,
        originalFilename: "public-blog.png",
        kind: "IMAGE",
        expectedMimeType: "image/png",
        expectedSizeBytes: 8n,
        uploadExpiresAt: new Date(Date.now() + 600000),
        status: "READY",
        mimeType: "image/png",
        sizeBytes: 8n,
        checksumSha256: "a".repeat(64),
        width: 8,
        height: 8,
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
        checksumSha256: createHash("sha256").update(bytes).digest("hex"),
      },
    });
    const author = await prisma.blogAuthor.create({
      data: { displayName: "Original writer", slug: marker },
    });
    authorId = author.id;
    const category = await prisma.blogCategory.create({
      data: { name: "Architecture", slug: marker },
    });
    categoryId = category.id;
    await prisma.blogCategoryTranslation.create({
      data: { categoryId, locale: "tr", name: "Mimari", slug: marker },
    });
    const tag = await prisma.blogTag.create({ data: { name: "Backend", slug: marker } });
    tagId = tag.id;
    await prisma.blogTagTranslation.create({
      data: { tagId, locale: "tr", name: "Sunucu", slug: marker },
    });
    const publication = new BlogPublicationService(prisma);
    async function fixture(suffix: string) {
      const post = await prisma.blogPost.create({
        data: {
          authorId: author.id,
          title: `${marker} ${suffix}`,
          slug: `${marker}-${suffix}`,
          excerpt: "Published excerpt",
          body: doc("Safe English text <script>never execute</script>"),
          seoTitle: "Published SEO title",
        },
      });
      posts.push(post.id);
      await prisma.blogPostTranslation.create({
        data: {
          postId: post.id,
          locale: "tr",
          title: `${marker} Türkçe ${suffix}`,
          slug: `${marker}-${suffix}-tr`,
          body: doc("Türkçe yayın metni"),
        },
      });
      await prisma.blogPostCategory.create({ data: { postId: post.id, categoryId: category.id } });
      await prisma.blogPostTag.create({ data: { postId: post.id, tagId: tag.id } });
      return post;
    }
    async function submit(id: string) {
      const ready = await publication.get(id);
      assert.deepEqual(ready.blockers, []);
      const result = await publication.command(id, actor, {
        action: "submit",
        expectedSourceHash: ready.sourceHash,
      });
      assert.ok(result.working);
      return result.working;
    }
    async function publish(id: string, working: Awaited<ReturnType<typeof submit>>) {
      const approved = await publication.command(id, actor, {
        action: "approve",
        revisionId: working.id,
        expectedVersion: working.version,
      });
      assert.ok(approved.working);
      const live = await publication.command(id, actor, {
        action: "publish",
        revisionId: approved.working.id,
        expectedVersion: approved.working.version,
      });
      assert.ok(live.live);
      return live.live;
    }
    const mainPost = await fixture("article"),
      related = await fixture("related"),
      draft = await fixture("draft");
    await prisma.$transaction(async (tx) => {
      await replaceBlogMedia(tx, blogPostMediaKey(mainPost.id), media.id);
      await replaceBlogMedia(tx, blogAuthorMediaKey(author.id), media.id);
    });
    api = createApp().listen(0, "127.0.0.1");
    await once(api, "listening");
    const address = api.address();
    assert.ok(address && typeof address !== "string");
    const apiOrigin = `http://127.0.0.1:${address.port}`;
    const get = (path: string) =>
      fetch(`${apiOrigin}${path}`, {
        redirect: "manual",
        cache: "no-store",
        signal: AbortSignal.timeout(20000),
      });
    const detail = (locale = "en", s = slug) => `/api/v1/public/blog/${locale}/${s}`;
    const list = async (suffix = "") => {
      const res = await get(`/api/v1/public/blog?locale=en&categoryId=${category.id}${suffix}`);
      assert.equal(res.status, 200);
      assert.equal(res.headers.get("cache-control"), "no-store");
      return publicBlogListResponseSchema.parse(await res.json()).data;
    };
    assert.equal((await get(detail())).status, 404);
    assert.equal((await get(`${detail()}/media/${media.id}`)).status, 404);
    assert.deepEqual((await list()).items, []);
    assert.equal((await get("/api/v1/public/blog?locale=de")).status, 400);
    const review = await submit(mainPost.id);
    assert.equal((await get(detail())).status, 404);
    check("Draft and review isolation, strict list validation");
    const live = await publish(mainPost.id, review);
    const otherLive = await publish(related.id, await submit(related.id));
    const enRes = await get(detail()),
      trRes = await get(detail("tr", `${slug}-tr`));
    assert.equal(enRes.status, 200);
    assert.equal(trRes.status, 200);
    const en = publicBlogDetailResponseSchema.parse(await enRes.json()).data,
      tr = publicBlogDetailResponseSchema.parse(await trRes.json()).data;
    assert.equal(en.title, `${marker} article`);
    assert.equal(tr.title, `${marker} Türkçe article`);
    assert.equal(tr.categories[0]?.name, "Mimari");
    assert.equal(en.alternates.tr, `${slug}-tr`);
    assert.equal((await get(detail("tr"))).status, 404);
    assert.equal((await get(detail("en", draft.slug))).status, 404);
    assert.deepEqual(
      en.related.map((item) => item.id),
      [related.id],
    );
    // Own fixture only: an inconsistent sibling projection must never grant public access.
    const sibling = await prisma.blogPublishedLocale.findUniqueOrThrow({
      where: { postId_locale: { postId: mainPost.id, locale: "tr" } },
    });
    await prisma.blogPublishedLocale.delete({
      where: { postId_locale: { postId: mainPost.id, locale: "tr" } },
    });
    try {
      assert.equal((await get(detail())).status, 404);
      assert.equal((await get(`${detail()}/media/${media.id}`)).status, 404);
      assert.ok(!(await list()).items.some((item) => item.id === mainPost.id));
    } finally {
      await prisma.blogPublishedLocale.create({
        data: {
          postId: sibling.postId,
          locale: sibling.locale,
          revisionId: sibling.revisionId,
          slug: sibling.slug,
          publishedAt: sibling.publishedAt,
        },
      });
    }
    check(
      "Strict bilingual detail, alternate slugs, incomplete projection rejection and related published articles",
    );
    const first = await list(`&tagId=${tag.id}&limit=1`),
      second = await list(`&tagId=${tag.id}&limit=1&page=2`);
    assert.equal(first.hasNext, true);
    assert.equal(second.hasNext, false);
    assert.deepEqual(
      [first.items[0]?.id, second.items[0]?.id].sort(),
      [mainPost.id, related.id].sort(),
    );
    assert.deepEqual((await list(`&tagId=${randomUUID()}`)).items, []);
    check("Snapshot taxonomy filters and stable pagination");
    const image = await get(`${detail()}/media/${media.id}`);
    assert.equal(image.status, 200);
    assert.equal(image.headers.get("content-type"), "image/webp");
    assert.match(image.headers.get("cache-control") ?? "", /no-store/);
    assert.deepEqual(Buffer.from(await image.arrayBuffer()), bytes);
    assert.equal((await get(`${detail()}/media/${randomUUID()}`)).status, 404);
    assert.equal((await get(`${detail("tr")}/media/${media.id}`)).status, 404);
    check("Real authorized WebP bytes and invalid scope rejection");
    const webDir = resolve(process.cwd(), "../web"),
      next = createRequire(resolve(webDir, "package.json")).resolve("next/dist/bin/next");
    const probe = createServer();
    probe.listen(3111, "127.0.0.1");
    await once(probe, "listening");
    await new Promise<void>((done, reject) =>
      probe.close((error) => (error ? reject(error) : done())),
    );
    web = spawn(process.execPath, [next, "start", "--hostname", "127.0.0.1", "--port", "3111"], {
      cwd: webDir,
      env: {
        ...process.env,
        NODE_ENV: "production",
        CMS_API_ORIGIN: apiOrigin,
        SITE_ORIGIN: webOrigin,
      },
      stdio: "ignore",
    });
    let failed = false;
    web.on("error", () => {
      failed = true;
    });
    const webGet = (path: string) =>
      fetch(`${webOrigin}${path}`, {
        redirect: "manual",
        cache: "no-store",
        signal: AbortSignal.timeout(20000),
      });
    let ready = false;
    const deadline = Date.now() + 45000;
    while (!failed && web.exitCode === null && Date.now() < deadline) {
      try {
        const res = await webGet("/en");
        await res.body?.cancel();
        if (res.ok) {
          ready = true;
          break;
        }
      } catch {
        /* startup */
      }
      await delay(300);
    }
    assert.ok(ready, "Production web did not start");
    const enPath = `/en/blog/${slug}`,
      trPath = `/tr/blog/${slug}-tr`,
      mediaPath = `/api/public-blog-media/en/${slug}/${media.id}`;
    const htmlRes = await webGet(enPath);
    assert.equal(htmlRes.status, 200);
    const html = await htmlRes.text();
    assert.ok(
      html.includes("Published SEO title") &&
        html.includes(mediaPath) &&
        html.includes(trPath) &&
        html.includes("&lt;script&gt;never execute&lt;/script&gt;"),
    );
    assert.ok(!html.includes("<script>never execute</script>"));
    const turkish = await webGet(trPath);
    assert.equal(turkish.status, 200);
    assert.ok((await turkish.text()).includes("Türkçe yayın metni"));
    const proxyImage = await webGet(mediaPath);
    assert.equal(proxyImage.status, 200);
    assert.deepEqual(Buffer.from(await proxyImage.arrayBuffer()), bytes);
    const listing = await webGet(`/en/blog?categoryId=${category.id}`);
    assert.equal(listing.status, 200);
    assert.ok((await listing.text()).includes(enPath));
    const search = await webGet(
      `/en/search/results?query=${marker}&kind=BLOG&categoryId=${category.id}&tagId=${tag.id}`,
    );
    assert.equal(search.status, 200);
    assert.ok((await search.text()).includes(enPath));
    check("Production Next HTML, localized routes, search links and media proxy");
    await prisma.blogPost.update({
      where: { id: mainPost.id },
      data: { title: "Unpublished draft change" },
    });
    await prisma.blogAuthor.update({
      where: { id: author.id },
      data: { displayName: "Edited writer" },
    });
    await prisma.blogPostCategory.deleteMany({ where: { postId: mainPost.id } });
    await prisma.$transaction(async (tx) => {
      await replaceBlogMedia(tx, blogPostMediaKey(mainPost.id), null);
      await replaceBlogMedia(tx, blogAuthorMediaKey(author.id), null);
    });
    const after = publicBlogDetailResponseSchema.parse(await (await get(detail())).json()).data;
    assert.equal(after.title, en.title);
    assert.equal(after.author.displayName, en.author.displayName);
    assert.equal(after.coverMediaId, media.id);
    assert.ok((await list()).items.some((item) => item.id === mainPost.id));
    await assert.rejects(() => requestMediaDeletion(media.id), { code: "MEDIA_IN_USE" });
    check("Live snapshot, taxonomy and media survive editorial changes");
    await publication.command(related.id, actor, {
      action: "unpublish",
      revisionId: otherLive.id,
      expectedVersion: otherLive.version,
    });
    assert.deepEqual(
      publicBlogDetailResponseSchema.parse(await (await get(detail())).json()).data.related,
      [],
    );
    await publication.command(mainPost.id, actor, {
      action: "unpublish",
      revisionId: live.id,
      expectedVersion: live.version,
    });
    assert.equal((await get(detail())).status, 404);
    assert.equal((await get(detail("tr", `${slug}-tr`))).status, 404);
    assert.equal((await get(`${detail()}/media/${media.id}`)).status, 404);
    assert.equal((await webGet(enPath)).status, 404);
    assert.equal((await webGet(mediaPath)).status, 404);
    assert.deepEqual((await list()).items, []);
    const finalSearch = await get(`/api/v1/public/search?locale=en&query=${marker}&kind=BLOG`);
    assert.equal(finalSearch.status, 200);
    assert.deepEqual(
      rankedContentSearchResponseSchema.parse(await finalSearch.json()).data.items,
      [],
    );
    await assert.rejects(() => requestMediaDeletion(media.id), { code: "MEDIA_IN_USE" });
    check("Unpublish removes detail, related posts, list and media; history remains");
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
            await tx.mediaReference.deleteMany({ where: { mediaAssetId: media.id } });
            await tx.blogPublishedLocale.deleteMany({ where: { postId: { in: posts } } });
            await tx.blogRevision.deleteMany({ where: { postId: { in: posts } } });
            await tx.blogPost.deleteMany({ where: { id: { in: posts } } });
            if (categoryId) await tx.blogCategory.delete({ where: { id: categoryId } });
            if (tagId) await tx.blogTag.delete({ where: { id: tagId } });
            if (authorId) await tx.blogAuthor.delete({ where: { id: authorId } });
            await tx.mediaVariant.deleteMany({ where: { id: variant.id, mediaAssetId: media.id } });
            await tx.mediaAsset.deleteMany({ where: { id: media.id } });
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
  assert.equal(passed, 7);
  console.log(`[PUBLIC_BLOG_E2E] ${passed}/7 checks passed`);
}
main().catch((error: unknown) => {
  console.error("[PUBLIC_BLOG_E2E] FAIL", {
    completedChecks: passed,
    name: error instanceof Error ? error.name : "Unknown",
    location:
      error instanceof Error
        ? error.stack
            ?.split("\n")
            .find((line) => line.includes("verify-page-public-blog-e2e.ts"))
            ?.trim()
        : undefined,
  });
  process.exitCode = 1;
});
