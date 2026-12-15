import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { join } from "node:path";
import { Client } from "pg";
import { env } from "../src/config/env.js";

const target = "20261215230000_ranked_content_search";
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
const check = (label) => console.log(`[RANKED_SEARCH_MODELS] PASS ${++passed}: ${label}`);
const sql = (text, params = []) => client.query(text, params);
const row = async (text, params = []) => (await sql(text, params)).rows[0];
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

    const ranked = async (locale, query, kind = null, category = null, tag = null) =>
      (
        await sql(
          "SELECT * FROM corp_ranked_search_candidates($1, $2, $3, $4, $5) ORDER BY score DESC, kind, id",
          [locale, query, kind, category, tag],
        )
      ).rows;
    const title = await row(
      "INSERT INTO pages(title, slug, body, status, published_at, updated_at) VALUES ('architecture', 'title-match', '', 'PUBLISHED', now(), now()) RETURNING id",
    );
    const body = await row(
      "INSERT INTO pages(title, slug, body, status, published_at, updated_at) VALUES ('example', 'body-match', 'architecture', 'PUBLISHED', now(), now()) RETURNING id",
    );
    const hits = await ranked("en", "architecture", "PAGE");
    assert.deepEqual(
      hits.map((hit) => hit.id),
      [title.id, body.id],
    );
    assert.ok(hits[0].score > hits[1].score);
    await sql(
      "INSERT INTO page_blocks(page_id, type, position, schema_version, data, is_enabled, updated_at) VALUES ($1, 'RICH_TEXT', 0, 1, $2::jsonb, true, now())",
      [title.id, JSON.stringify({ sections: [{ kind: "PARAGRAPH", text: "architecture" }] })],
    );
    assert.equal((await ranked("en", "architecture")).length, 2);
    check("Weighted ranking and deduplication");
    await sql(
      "INSERT INTO pages(title, slug, body, status, published_at, updated_at) SELECT 'architecture', 'ranked-' || n, '', 'PUBLISHED', now(), now() FROM generate_series(1, 60) AS n",
    );
    const all = await ranked("en", "architecture");
    assert.equal(all.length, 62);
    assert.deepEqual(all, await ranked("en", "architecture"));
    assert.deepEqual(
      all.filter((hit) => hit.score === all[0].score).map((hit) => hit.id),
      all
        .filter((hit) => hit.score === all[0].score)
        .map((hit) => hit.id)
        .sort(),
    );
    assert.deepEqual(await ranked("en", "architecture", "BLOG"), []);
    assert.deepEqual(await ranked("en", "architecture", null, randomUUID()), []);
    assert.deepEqual(await ranked("tr", "architecture"), []);
    assert.deepEqual(await ranked("en", "the and"), []);
    check("Beyond 50 candidates, stable ties, filters and empty tsquery");
    await sql("UPDATE pages SET status = 'DRAFT', published_at = NULL WHERE id = $1", [title.id]);
    assert.ok(!(await ranked("en", "architecture")).some((hit) => hit.id === title.id));
    check("Unpublish immediately removes the candidate");
    assert.equal(passed, 4);
    console.log(`[RANKED_SEARCH_MODELS] ${passed}/4 checks passed`);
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
  console.error("[RANKED_SEARCH_MODELS] FAIL", {
    completedChecks: passed,
    code: error.code,
    name: error.name,
    constraint: error.constraint,
    message: error.message,
  });
  process.exitCode = 1;
});
