import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { join } from "node:path";
import { Client } from "pg";
import { env } from "../src/config/env.js";

const target = "20261215220000_content_search";
const migrations = fileURLToPath(new URL("../prisma/migrations/", import.meta.url));
const url = new URL(env.DATABASE_URL);
assert.ok(
  env.NODE_ENV !== "production" &&
    ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname) &&
    url.port === "5435" &&
    ["/corporate_web", "/corporate_web_test"].includes(url.pathname),
  "Local database only",
);
const schema = `corp011_search_${randomUUID().replaceAll("-", "")}`;
const client = new Client({ connectionString: env.DATABASE_URL });
let created = false;
let passed = 0;
const check = (label) => console.log(`[CONTENT_SEARCH_MODELS] PASS ${++passed}: ${label}`);
const sql = (text, params = []) => client.query(text, params);
const row = async (text, params = []) => (await sql(text, params)).rows[0];
const search = async (locale, query, limit = 50) =>
  (await sql("SELECT * FROM corp_search_candidates($1, $2, $3)", [locale, query, limit])).rows;
const ids = async (locale, query) => (await search(locale, query)).map((result) => result.id);
const doc = (text) => ({
  type: "doc",
  content: [
    {
      type: "paragraph",
      content: [
        {
          type: "text",
          text,
          marks: [{ type: "link", attrs: { href: "https://secreturlword.example" } }],
        },
      ],
    },
  ],
});
async function main() {
  await client.connect();
  try {
    await sql(`CREATE SCHEMA "${schema}"`);
    created = true;
    await sql(`SET search_path TO "${schema}", pg_catalog`);
    const names = (await readdir(migrations)).filter((name) => /^\d{14}_/.test(name)).sort();
    assert.ok(names.includes(target));
    for (const name of names.filter((name) => name <= target))
      await sql(await readFile(join(migrations, name, "migration.sql"), "utf8"));
    const indexes = (
      await sql(
        "SELECT indexname, indexdef FROM pg_indexes WHERE schemaname = $1 AND indexname LIKE 'idx_search_%' ORDER BY indexname",
        [schema],
      )
    ).rows;
    assert.equal(indexes.length, 6);
    assert.ok(indexes.every((index) => /USING gin/i.test(index.indexdef)));
    check("Migration replay and six GIN expression indexes");

    const page = await row(
      "INSERT INTO pages(title, slug, body, status, published_at, updated_at) VALUES ('Architectures', 'architectures', 'visiblebodyword', 'PUBLISHED', now(), now()) RETURNING id",
    );
    await sql(
      "INSERT INTO page_translations(page_id, locale, title, slug, body, updated_at) VALUES ($1, 'tr', 'Kitaplar', 'kitaplar', 'turkishbodyword', now())",
      [page.id],
    );
    const block = await row(
      "INSERT INTO page_blocks(page_id, type, position, schema_version, data, is_enabled, updated_at) VALUES ($1, 'RICH_TEXT', 0, 1, $2::jsonb, true, now()) RETURNING id",
      [
        page.id,
        JSON.stringify({
          sections: [{ kind: "PARAGRAPH", text: "blockvisibleword visiblebodyword" }],
        }),
      ],
    );
    await sql(
      "INSERT INTO page_block_translations(block_id, locale, schema_version, data, updated_at) VALUES ($1, 'tr', 1, $2::jsonb, now())",
      [block.id, JSON.stringify({ sections: [{ kind: "PARAGRAPH", text: "turkishblockword" }] })],
    );
    assert.deepEqual(await ids("en", "architecture"), [page.id]);
    assert.deepEqual(await ids("tr", "kitap"), [page.id]);
    assert.deepEqual(await ids("en", "visiblebodyword"), [page.id]);
    assert.deepEqual(await ids("tr", "turkishbodyword"), [page.id]);
    assert.deepEqual(await ids("tr", "architecture"), []);
    assert.deepEqual(await ids("en", "turkishbodyword"), []);
    check("English/Turkish stemming, no fallback and deduplication");
    assert.deepEqual(await ids("en", "blockvisibleword"), [page.id]);
    assert.deepEqual(await ids("tr", "turkishblockword"), [page.id]);
    await sql("UPDATE page_blocks SET is_enabled = false WHERE id = $1", [block.id]);
    assert.deepEqual(await ids("en", "blockvisibleword"), []);
    assert.deepEqual(await ids("tr", "turkishblockword"), []);
    await sql("UPDATE pages SET status = 'DRAFT', published_at = NULL WHERE id = $1", [page.id]);
    assert.deepEqual(await ids("en", "architecture"), []);
    assert.deepEqual(await ids("tr", "kitap"), []);
    check("Enabled block and published page visibility");

    const author = await row(
      "INSERT INTO blog_authors(display_name, slug, updated_at) VALUES ('Writer', 'writer', now()) RETURNING id",
    );
    const post = await row(
      "INSERT INTO blog_posts(author_id, title, slug, updated_at) VALUES ($1, 'draftonlyword', 'draft', now()) RETURNING id",
      [author.id],
    );
    const actor = randomUUID();
    const snapshot = {
      en: {
        title: "Published title",
        slug: "live",
        excerpt: "excerptexample",
        body: doc("livebodyword"),
      },
      tr: {
        title: "Yayımlanan yazı",
        slug: "yayin",
        excerpt: "trsummaryword",
        body: doc("trliveword"),
      },
      author: { displayName: "authorsearchword" },
      categories: [{ en: { name: "categorysearchword" }, tr: { name: "trcategoryword" } }],
      tags: [],
    };
    const revision = await row(
      "INSERT INTO blog_revisions(post_id, number, state, working_slot, source_hash, snapshot, created_by_id, updated_at) VALUES ($1, 1, 'IN_REVIEW', 0, $2, $3::jsonb, $4, now()) RETURNING id",
      [post.id, "a".repeat(64), JSON.stringify(snapshot), actor],
    );
    assert.deepEqual(await ids("en", "livebodyword"), []);
    assert.deepEqual(await ids("en", "draftonlyword"), []);
    await sql(
      "UPDATE blog_revisions SET state = 'PUBLISHED', working_slot = number, published_at = now(), published_by_id = $2 WHERE id = $1",
      [revision.id, actor],
    );
    const project =
      "INSERT INTO blog_published_locales(post_id, locale, revision_id, slug, published_at) SELECT post_id, $2, id, $3, published_at FROM blog_revisions WHERE id = $1";
    await sql(project, [revision.id, "en", "live"]);
    assert.deepEqual(await ids("en", "livebodyword"), []);
    await sql(project, [revision.id, "tr", "yayin"]);
    assert.deepEqual(await ids("en", "livebodyword"), [post.id]);
    assert.deepEqual(await ids("tr", "trliveword"), [post.id]);
    assert.deepEqual(await ids("en", "trliveword"), []);
    assert.deepEqual(await ids("en", "draftonlyword"), []);
    check("Review and incomplete projection hidden; bilingual publication visible");
    for (const term of ["excerptexample", "authorsearchword", "categorysearchword"])
      assert.deepEqual(await ids("en", term), [post.id]);
    assert.deepEqual(await ids("tr", "trcategoryword"), [post.id]);
    for (const term of ["secreturlword", "paragraph", "link", "trcategoryword"])
      assert.deepEqual(await ids("en", term), []);
    await sql("UPDATE blog_posts SET title = 'changededitorialword' WHERE id = $1", [post.id]);
    assert.deepEqual(await ids("en", "changededitorialword"), []);
    assert.deepEqual(await ids("en", "livebodyword"), [post.id]);
    check("Visible snapshot fields only; no URL/markup or mutable draft leakage");
    assert.deepEqual(await ids("en", "the and"), []);
    assert.deepEqual(await ids("en", "!!!"), []);
    assert.deepEqual(await ids("de", "livebodyword"), []);
    assert.deepEqual(await ids("en", "x".repeat(161)), []);
    assert.deepEqual(await ids("en", "livebodyword ' OR 1=1 --"), []);
    check("Empty tsquery, invalid locale, query bounds and parameter binding");
    await sql("BEGIN");
    await sql("DELETE FROM blog_published_locales WHERE post_id = $1", [post.id]);
    assert.deepEqual(await ids("en", "livebodyword"), []);
    await sql("ROLLBACK");
    assert.deepEqual(await ids("en", "livebodyword"), [post.id]);
    await sql("DELETE FROM blog_published_locales WHERE post_id = $1", [post.id]);
    await sql("UPDATE blog_revisions SET retired_at = now(), retired_by_id = $2 WHERE id = $1", [
      revision.id,
      actor,
    ]);
    assert.deepEqual(await ids("en", "livebodyword"), []);
    assert.deepEqual(await ids("tr", "trliveword"), []);
    check("Transactional rollback and immediate unpublish visibility");
    assert.equal(passed, 7);
    console.log(`[CONTENT_SEARCH_MODELS] ${passed}/7 checks passed`);
  } finally {
    try {
      await sql("ROLLBACK");
      if (created) await sql(`DROP SCHEMA "${schema}" CASCADE`);
    } finally {
      await client.end();
    }
  }
}
main().catch((error) => {
  console.error("[CONTENT_SEARCH_MODELS] FAIL", {
    completedChecks: passed,
    code: error.code,
    name: error.name,
    constraint: error.constraint,
    message: error.message,
  });
  process.exitCode = 1;
});
