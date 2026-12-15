import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { env } from "../src/config/env.js";
import { prisma, connectDatabase, disconnectDatabase } from "../src/lib/prisma.js";
import { BlogPublicationService } from "../src/modules/blog/blog-publication.service.js";
import { ContentSearchRepository } from "../src/modules/search/content-search.repository.js";

const db = new URL(env.DATABASE_URL);
assert.ok(
  env.NODE_ENV !== "production" &&
    ["localhost", "127.0.0.1", "[::1]"].includes(db.hostname) &&
    db.port === "5435" &&
    ["/corporate_web", "/corporate_web_test"].includes(db.pathname),
  "Local database only",
);
const marker = `search${randomUUID()
  .replaceAll("-", "")
  .replace(/\d/g, (digit) => String.fromCharCode(103 + Number(digit)))}`;
const actorId = randomUUID(); // Revision audit IDs intentionally have no User FK.
const doc = (text: string) => ({
  type: "doc",
  content: [{ type: "paragraph", content: [{ type: "text", text }] }],
});
let passed = 0;
const check = (label: string) => console.log(`[CONTENT_SEARCH] PASS ${++passed}: ${label}`);
const repository = new ContentSearchRepository(prisma);
const publication = new BlogPublicationService(prisma);
const query = (locale: "en" | "tr", word: string) =>
  repository.findMatches({ locale, query: word });
async function main() {
  let authorId: string | undefined, postId: string | undefined, pageId: string | undefined;
  try {
    await connectDatabase();
    const author = await prisma.blogAuthor.create({
      data: { displayName: "Search smoke author", slug: marker },
    });
    authorId = author.id;
    const post = await prisma.blogPost.create({
      data: { authorId, title: "Search draft", slug: marker, body: doc(`${marker}english`) },
    });
    postId = post.id;
    await prisma.blogPostTranslation.create({
      data: {
        postId,
        locale: "tr",
        title: "Arama taslağı",
        slug: `${marker}-tr`,
        body: doc(`${marker}turkish`),
      },
    });
    assert.deepEqual(await query("en", `${marker}english`), []);
    const ready = await publication.get(postId);
    assert.deepEqual(ready.blockers, []);
    const submitted = await publication.command(postId, actorId, {
      action: "submit",
      expectedSourceHash: ready.sourceHash,
    });
    assert.ok(submitted.working);
    assert.deepEqual(await query("en", `${marker}english`), []);
    const approved = await publication.command(postId, actorId, {
      action: "approve",
      revisionId: submitted.working.id,
      expectedVersion: submitted.working.version,
    });
    assert.ok(approved.working);
    const published = await publication.command(postId, actorId, {
      action: "publish",
      revisionId: approved.working.id,
      expectedVersion: approved.working.version,
    });
    assert.ok(published.live);
    assert.deepEqual(
      (await query("en", `${marker}english`)).map((match) => [
        match.kind,
        match.id,
        match.slug,
        match.title,
      ]),
      [["BLOG", postId, marker, "Search draft"]],
    );
    assert.deepEqual(
      (await query("tr", `${marker}turkish`)).map((match) => [match.kind, match.id, match.slug]),
      [["BLOG", postId, `${marker}-tr`]],
    );
    assert.deepEqual(await query("en", `${marker}turkish`), []);
    check("Repository discovers only the published bilingual snapshot");
    await prisma.blogPost.update({
      where: { id: postId },
      data: { title: "Edited draft", body: doc(`${marker}edited`) },
    });
    assert.deepEqual(await query("en", `${marker}edited`), []);
    assert.equal((await query("en", `${marker}english`))[0]?.title, "Search draft");
    const nextReady = await publication.get(postId);
    const nextReview = await publication.command(postId, actorId, {
      action: "submit",
      expectedSourceHash: nextReady.sourceHash,
    });
    assert.ok(nextReview.working);
    const nextApproved = await publication.command(postId, actorId, {
      action: "approve",
      revisionId: nextReview.working.id,
      expectedVersion: nextReview.working.version,
    });
    assert.ok(nextApproved.working);
    const nextLive = await publication.command(postId, actorId, {
      action: "publish",
      revisionId: nextApproved.working.id,
      expectedVersion: nextApproved.working.version,
    });
    assert.ok(nextLive.live);
    assert.deepEqual(await query("en", `${marker}english`), []);
    assert.equal((await query("en", `${marker}edited`))[0]?.title, "Edited draft");
    check("Draft isolation and immediate replacement publication");
    await publication.command(postId, actorId, {
      action: "unpublish",
      revisionId: nextLive.live.id,
      expectedVersion: nextLive.live.version,
    });
    assert.deepEqual(await query("en", `${marker}edited`), []);
    assert.deepEqual(await query("tr", `${marker}turkish`), []);
    check("Unpublish removes both languages from discovery");
    const page = await prisma.page.create({
      data: {
        title: "Search page",
        slug: `${marker}-page`,
        body: `${marker}page`,
        status: "PUBLISHED",
        publishedAt: new Date(),
      },
    });
    pageId = page.id;
    const block = await prisma.pageBlock.create({
      data: {
        pageId,
        type: "RICH_TEXT",
        position: 0,
        schemaVersion: 1,
        data: { sections: [{ kind: "PARAGRAPH", text: `${marker}block` }] },
      },
    });
    await prisma.pageTranslation.create({
      data: {
        pageId,
        locale: "tr",
        title: "Arama sayfası",
        slug: `${marker}-sayfa`,
        body: `${marker}sayfa`,
      },
    });
    assert.deepEqual(
      (await query("en", `${marker}block`)).map((match) => [match.kind, match.id]),
      [["PAGE", pageId]],
    );
    // A matching SQL candidate cannot bypass existing public-page completeness rules.
    assert.deepEqual(await query("tr", `${marker}sayfa`), []);
    await prisma.pageBlockTranslation.create({
      data: {
        blockId: block.id,
        locale: "tr",
        schemaVersion: 1,
        data: { sections: [{ kind: "PARAGRAPH", text: `${marker}blok` }] },
      },
    });
    assert.deepEqual(
      (await query("tr", `${marker}blok`)).map((match) => match.id),
      [pageId],
    );
    await prisma.pageBlock.update({ where: { id: block.id }, data: { isEnabled: false } });
    assert.deepEqual(await query("en", `${marker}block`), []);
    assert.deepEqual(await query("tr", `${marker}blok`), []);
    await prisma.page.update({
      where: { id: pageId },
      data: { status: "DRAFT", publishedAt: null },
    });
    assert.deepEqual(await query("en", `${marker}page`), []);
    assert.deepEqual(await query("tr", `${marker}sayfa`), []);
    check("CMS public-page guard, locale completeness and enabled blocks");
    assert.deepEqual(await query("en", "the and"), []);
    await assert.rejects(() => repository.findMatches({ locale: "de", query: "test" }));
    check("Stopwords and strict repository input validation");
    console.log(`[CONTENT_SEARCH] ${passed}/5 checks passed`);
  } finally {
    try {
      if (pageId) await prisma.page.delete({ where: { id: pageId } });
      if (postId)
        await prisma.$transaction(async (tx) => {
          await tx.blogPublishedLocale.deleteMany({ where: { postId } });
          await tx.blogRevision.deleteMany({ where: { postId } });
          await tx.blogPost.delete({ where: { id: postId } });
        });
      if (authorId) await prisma.blogAuthor.delete({ where: { id: authorId } });
    } finally {
      await disconnectDatabase();
    }
  }
}
main().catch((error: unknown) => {
  console.error("[CONTENT_SEARCH] FAIL", {
    completedChecks: passed,
    name: error instanceof Error ? error.name : "Unknown",
    message: error instanceof Error ? error.message : "Unknown",
  });
  process.exitCode = 1;
});
