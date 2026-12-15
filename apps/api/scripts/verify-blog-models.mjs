import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { join } from "node:path";
import { Client } from "pg";
import { env } from "../src/config/env.js";

const target = "20261215160000_blog_foundation";
const migrations = fileURLToPath(new URL("../prisma/migrations/", import.meta.url));
const url = new URL(env.DATABASE_URL);
assert.ok(
  env.NODE_ENV !== "production" &&
    ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname) &&
    url.port === "5435" &&
    ["/corporate_web", "/corporate_web_test"].includes(url.pathname),
  "Local database only",
);
const schema = `corp011_smoke_${randomUUID().replaceAll("-", "")}`;
const client = new Client({ connectionString: env.DATABASE_URL });
let passed = 0;
let created = false;
const check = (label) => console.log(`[BLOG_MODELS] PASS ${++passed}: ${label}`);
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
    check("All migrations through blog foundation replayed in isolated schema");

    const author = await row(
      "INSERT INTO blog_authors (display_name, slug, updated_at) VALUES ('Author', 'author', now()) RETURNING *",
    );
    assert.equal(author.user_id, null);
    assert.equal(author.is_active, true);
    await reject(
      "INSERT INTO blog_authors (display_name, slug, updated_at) VALUES ('Other', 'author', now())",
      [],
      "23505",
    );
    await reject("UPDATE blog_authors SET display_name = ' ' WHERE id = $1", [author.id]);
    check("Author profile defaults, slug uniqueness and nonblank display name");

    const user = await row(
      "INSERT INTO users (email, password_hash, display_name, updated_at) VALUES ('blog-fixture@example.invalid', 'fixture-only', 'Fixture', now()) RETURNING id",
    );
    await client.query("UPDATE blog_authors SET user_id = $1 WHERE id = $2", [user.id, author.id]);
    await reject(
      "INSERT INTO blog_authors (display_name, slug, user_id, updated_at) VALUES ('Other', 'other', $1, now())",
      [user.id],
      "23505",
    );
    await reject(
      "UPDATE blog_authors SET user_id = $1 WHERE id = $2",
      [randomUUID(), author.id],
      "23503",
    );
    check("Optional account link: unique and FK-protected");

    const post = await row(
      "INSERT INTO blog_posts (author_id, title, slug, updated_at) VALUES ($1, 'Post', 'post', now()) RETURNING *",
      [author.id],
    );
    assert.equal(post.is_featured, false);
    assert.equal(post.excerpt, "");
    assert.equal(post.seo_title, null);
    assert.deepEqual(post.body, { type: "doc", content: [] });
    await reject(
      "INSERT INTO blog_posts (author_id, title, slug, updated_at) VALUES ($1, 'Other', 'other', now())",
      [randomUUID()],
      "23503",
    );
    await reject("DELETE FROM blog_authors WHERE id = $1", [author.id], "23503");
    check("Post defaults, required author and author delete restriction");

    for (const invalid of [
      null,
      [],
      {},
      { type: "doc" },
      { type: "doc", content: {} },
      { type: "other", content: [] },
      { type: "doc", content: [{ text: "x".repeat(524288) }] },
    ]) {
      await reject("UPDATE blog_posts SET body = $1::jsonb WHERE id = $2", [
        JSON.stringify(invalid),
        post.id,
      ]);
    }
    const doc = {
      type: "doc",
      content: [{ type: "paragraph", content: [{ type: "text", text: "Hello" }] }],
    };
    await client.query("UPDATE blog_posts SET body = $1::jsonb WHERE id = $2", [
      JSON.stringify(doc),
      post.id,
    ]);
    assert.deepEqual((await row("SELECT body FROM blog_posts WHERE id = $1", [post.id])).body, doc);
    check("JSONB envelope, size ceiling and structured draft storage");

    await reject("UPDATE blog_posts SET slug = 'invalid/slug' WHERE id = $1", [post.id]);
    await reject("UPDATE blog_posts SET title = ' ' WHERE id = $1", [post.id]);
    await reject(
      "INSERT INTO blog_posts (author_id, title, slug, updated_at) VALUES ($1, 'Duplicate', 'post', now())",
      [author.id],
      "23505",
    );
    const second = await row(
      "INSERT INTO blog_posts (author_id, title, slug, updated_at) VALUES ($1, 'Second', 'second', now()) RETURNING id",
      [author.id],
    );
    check("English slug uniqueness and title/slug checks");

    const translation =
      "INSERT INTO blog_post_translations (post_id, locale, title, slug, updated_at) VALUES ($1, $2, 'Türkçe', $3, now())";
    await client.query(translation, [post.id, "tr", "post"]);
    await reject(translation, [post.id, "tr", "another"], "23505");
    await reject(translation, [second.id, "tr", "post"], "23505");
    await reject(translation, [second.id, "en", "english"]);
    await reject(translation, [randomUUID(), "tr", "orphan"], "23503");
    await reject("UPDATE blog_post_translations SET body = '{}'::jsonb WHERE post_id = $1", [
      post.id,
    ]);
    check("Post translation composite identity, independent locale slug and body checks");

    const related = [];
    for (const [table, trans, fk, link] of [
      ["blog_categories", "blog_category_translations", "category_id", "blog_post_categories"],
      ["blog_tags", "blog_tag_translations", "tag_id", "blog_post_tags"],
    ]) {
      const tax = await row(
        `INSERT INTO ${table} (name, slug, updated_at) VALUES ('Topic', 'topic', now()) RETURNING id`,
      );
      const other = await row(
        `INSERT INTO ${table} (name, slug, updated_at) VALUES ('Other', 'other', now()) RETURNING id`,
      );
      await reject(
        `INSERT INTO ${table} (name, slug, updated_at) VALUES ('Duplicate', 'topic', now())`,
        [],
        "23505",
      );
      await reject(`UPDATE ${table} SET name = ' ' WHERE id = $1`, [tax.id]);
      await reject(`UPDATE ${table} SET slug = 'bad/slug' WHERE id = $1`, [tax.id]);
      const insert = `INSERT INTO ${trans} (${fk}, locale, name, slug, updated_at) VALUES ($1, $2, 'Konu', $3, now())`;
      await client.query(insert, [tax.id, "tr", "topic"]);
      await reject(insert, [tax.id, "tr", "second"], "23505");
      await reject(insert, [other.id, "tr", "topic"], "23505");
      await reject(insert, [other.id, "en", "topic-en"]);
      await reject(insert, [randomUUID(), "tr", "orphan"], "23503");
      related.push({ table, trans, fk, link, id: tax.id, other: other.id });
      check(`${table}: localized names, independent slug uniqueness and FK checks`);
    }
    for (const { link, fk, id, other } of related) {
      const insert = `INSERT INTO ${link} (post_id, ${fk}) VALUES ($1, $2)`;
      await client.query(insert, [post.id, id]);
      await client.query(insert, [post.id, other]);
      await client.query(insert, [second.id, id]);
      await reject(insert, [post.id, id], "23505");
      await reject(insert, [randomUUID(), id], "23503");
      await reject(insert, [post.id, randomUUID()], "23503");
      assert.equal(
        (await row(`SELECT count(*)::int AS count FROM ${link} WHERE post_id = $1`, [post.id]))
          .count,
        2,
      );
    }
    check("Many-to-many joins, duplicate keys and orphan protection");

    for (const { table, id } of related)
      await reject(`DELETE FROM ${table} WHERE id = $1`, [id], "23503");
    check("Referenced taxonomy cannot be deleted");

    await client.query("DELETE FROM users WHERE id = $1", [user.id]);
    assert.equal(
      (await row("SELECT user_id FROM blog_authors WHERE id = $1", [author.id])).user_id,
      null,
    );
    await client.query("DELETE FROM blog_posts WHERE id = $1", [post.id]);
    assert.equal(
      (
        await row("SELECT count(*)::int AS count FROM blog_post_translations WHERE post_id = $1", [
          post.id,
        ])
      ).count,
      0,
    );
    for (const { table, link, id, other } of related) {
      assert.equal(
        (await row(`SELECT count(*)::int AS count FROM ${link} WHERE post_id = $1`, [post.id]))
          .count,
        0,
      );
      assert.equal(
        (await row(`SELECT count(*)::int AS count FROM ${link} WHERE post_id = $1`, [second.id]))
          .count,
        1,
      );
      assert.equal(
        (await row(`SELECT count(*)::int AS count FROM ${table} WHERE id = $1`, [id])).count,
        1,
      );
      await client.query(`DELETE FROM ${table} WHERE id = $1`, [other]);
    }
    await client.query("DELETE FROM blog_posts WHERE id = $1", [second.id]);
    for (const { table, trans, fk, id } of related) {
      await client.query(`DELETE FROM ${table} WHERE id = $1`, [id]);
      assert.equal(
        (await row(`SELECT count(*)::int AS count FROM ${trans} WHERE ${fk} = $1`, [id])).count,
        0,
      );
    }
    assert.equal(
      (await row("SELECT count(*)::int AS count FROM blog_authors WHERE id = $1", [author.id]))
        .count,
      1,
    );
    check("Account SET NULL, post and taxonomy cascade boundaries");
    assert.equal(passed, 12);
    console.log(`[BLOG_MODELS] ${passed}/12 checks passed`);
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
  console.error("[BLOG_MODELS] FAIL", {
    completedChecks: passed,
    code: error.code,
    name: error.name,
    constraint: error.constraint,
  });
  process.exitCode = 1;
});
