import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { join } from "node:path";
import { Client } from "pg";
import { env } from "../src/config/env.js";

const target = "20261215210000_blog_publication";
const migrations = fileURLToPath(new URL("../prisma/migrations/", import.meta.url));
const url = new URL(env.DATABASE_URL);
assert.ok(
  env.NODE_ENV !== "production" &&
    ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname) &&
    url.port === "5435" &&
    ["/corporate_web", "/corporate_web_test"].includes(url.pathname),
  "Local database only",
);
const schema = `blog_publication_${randomUUID().replaceAll("-", "")}`;
const client = new Client({ connectionString: env.DATABASE_URL });
let passed = 0;
let created = false;
const check = (label) => console.log(`[BLOG_PUBLICATION_MODELS] PASS ${++passed}: ${label}`);
const reject = (sql, params = [], code = "23514") =>
  assert.rejects(() => client.query(sql, params), { code });
const row = async (sql, params = []) => (await client.query(sql, params)).rows[0];

async function main() {
  await client.connect();
  try {
    await client.query(`CREATE SCHEMA "${schema}"`);
    created = true;
    await client.query(`SET search_path TO "${schema}", pg_catalog`);
    const names = (await readdir(migrations)).filter((name) => /^\d{14}_/.test(name)).sort();
    assert.ok(names.includes(target));
    for (const name of names.filter((name) => name <= target)) {
      await client.query(await readFile(join(migrations, name, "migration.sql"), "utf8"));
    }
    check("All migrations through blog publication replayed in isolated schema");

    const author = await row(
      "INSERT INTO blog_authors (display_name, slug, updated_at) VALUES ('Author', 'writer', now()) RETURNING id",
    );
    const post = await row(
      "INSERT INTO blog_posts (author_id, title, slug, updated_at) VALUES ($1, 'Post', 'post', now()) RETURNING id",
      [author.id],
    );
    const other = await row(
      "INSERT INTO blog_posts (author_id, title, slug, updated_at) VALUES ($1, 'Other', 'other', now()) RETURNING id",
      [author.id],
    );
    const actor = randomUUID();
    const insert =
      "INSERT INTO blog_revisions (post_id, number, state, working_slot, source_hash, snapshot, created_by_id, updated_at) VALUES ($1, $2, $3, $4, $5, '{}'::jsonb, $6, now()) RETURNING id";
    const hash = "a".repeat(64);
    const first = await row(insert, [post.id, 1, "IN_REVIEW", 0, hash, actor]);
    await reject(insert, [post.id, 2, "APPROVED", 0, hash, actor], "23505");
    await reject(insert, [post.id, 2, "IN_REVIEW", 2, hash, actor]);
    await reject(insert, [post.id, 2, "APPROVED", 2, hash, actor]);
    check("Single working slot and valid state/slot pairing");
    await reject(insert, [post.id, 0, "WITHDRAWN", 0, hash, actor]);
    await reject(insert, [post.id, 2, "WITHDRAWN", 2, "invalid", actor]);
    await reject(insert, [post.id, 2, "PUBLISHED", 2, hash, actor]);
    await reject("UPDATE blog_revisions SET snapshot = '[]'::jsonb WHERE id = $1", [first.id]);
    check("Revision number, hash, snapshot and publication metadata constraints");
    await client.query(
      "UPDATE blog_revisions SET state = 'PUBLISHED', working_slot = number, published_at = now(), published_by_id = $2 WHERE id = $1",
      [first.id, actor],
    );
    const second = await row(insert, [post.id, 2, "IN_REVIEW", 0, hash, actor]);
    assert.ok(second.id);
    const live =
      "INSERT INTO blog_published_locales (post_id, locale, revision_id, slug, published_at) VALUES ($1, $2, $3, $4, now())";
    await client.query(live, [post.id, "en", first.id, "post"]);
    await client.query(live, [post.id, "tr", first.id, "yazi"]);
    await reject(live, [other.id, "en", first.id, "other"], "23503");
    await reject(live, [post.id, "de", first.id, "post"], "23514");
    const rival = await row(insert, [other.id, 1, "WITHDRAWN", 1, hash, actor]);
    await reject(live, [other.id, "en", rival.id, "post"], "23505");
    check("Composite revision ownership, locale and live slug uniqueness");
    await reject("DELETE FROM blog_posts WHERE id = $1", [post.id], "23503");
    await reject("DELETE FROM blog_revisions WHERE id = $1", [first.id], "23503");
    await client.query("DELETE FROM blog_published_locales WHERE post_id = $1", [post.id]);
    assert.equal(
      (await row("SELECT count(*)::int AS count FROM blog_revisions WHERE post_id = $1", [post.id]))
        .count,
      2,
    );
    check("History retention and restrictive foreign keys");
    assert.equal(passed, 5);
    console.log(`[BLOG_PUBLICATION_MODELS] ${passed}/5 checks passed`);
  } finally {
    try {
      await client.query("ROLLBACK");
      if (created) await client.query(`DROP SCHEMA "${schema}" CASCADE`);
    } finally {
      await client.end();
    }
  }
}
main().catch((error) => {
  console.error("[BLOG_PUBLICATION_MODELS] FAIL", {
    completedChecks: passed,
    code: error.code,
    name: error.name,
    constraint: error.constraint,
  });
  process.exitCode = 1;
});
