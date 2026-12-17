import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { performance } from "node:perf_hooks";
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
  "Local development database only",
);
const schema = `search_performance_${randomUUID().replaceAll("-", "")}`;
const client = new Client({ connectionString: env.DATABASE_URL, connectionTimeoutMillis: 5000 });
const sql = (text, params = []) => client.query(text, params);
const size = 1500;
const samples = 12;
const rare = "quasarbenchmark";
const common = "catalogbenchmark";
let created = false;
let passed = 0;
const check = (label) => console.log(`[SEARCH_PERFORMANCE] PASS ${++passed}: ${label}`);

const branches = [
  [
    "idx_search_pages_en",
    "pages",
    "corp_page_search_vector('pg_catalog.english'::regconfig, title, body)",
    "status = 'PUBLISHED' AND published_at IS NOT NULL",
    "english",
  ],
  [
    "idx_search_pages_tr",
    "page_translations",
    "corp_page_search_vector('pg_catalog.turkish'::regconfig, title, body)",
    "locale = 'tr'",
    "turkish",
  ],
  [
    "idx_search_blocks_en",
    "page_blocks",
    "corp_block_search_vector('pg_catalog.english'::regconfig, data)",
    "is_enabled AND schema_version = 1",
    "english",
  ],
  [
    "idx_search_blocks_tr",
    "page_block_translations",
    "corp_block_search_vector('pg_catalog.turkish'::regconfig, data)",
    "locale = 'tr' AND schema_version = 1",
    "turkish",
  ],
  [
    "idx_search_blog_en",
    "blog_revisions",
    "corp_blog_search_vector('pg_catalog.english'::regconfig, snapshot, 'en')",
    "state = 'PUBLISHED' AND retired_at IS NULL",
    "english",
  ],
  [
    "idx_search_blog_tr",
    "blog_revisions",
    "corp_blog_search_vector('pg_catalog.turkish'::regconfig, snapshot, 'tr')",
    "state = 'PUBLISHED' AND retired_at IS NULL",
    "turkish",
  ],
];

function indexes(plan) {
  return [
    ...(plan["Index Name"] ? [plan["Index Name"]] : []),
    ...(plan.Plans ?? []).flatMap(indexes),
  ];
}

async function explain(statement, params) {
  const result = await sql(`EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON) ${statement}`, params);
  const entry = result.rows[0]["QUERY PLAN"][0];
  return {
    rows: entry.Plan["Actual Rows"],
    planningMs: entry["Planning Time"],
    executionMs: entry["Execution Time"],
    sharedHits: entry.Plan["Shared Hit Blocks"] ?? 0,
    sharedReads: entry.Plan["Shared Read Blocks"] ?? 0,
    indexes: indexes(entry.Plan),
  };
}

async function seed() {
  // Synthetic SQL fixtures only: these measure the SQL candidate function, not public snapshot validation.
  await sql(
    `INSERT INTO pages(title, slug, body, status, published_at, updated_at)
    SELECT CASE WHEN n % 250 = 0 THEN $1 ELSE $2 END, 'perf-page-' || n, $2,
      'PUBLISHED', now(), now() FROM generate_series(1, $3::int) AS n`,
    [rare, common, size],
  );
  await sql(`INSERT INTO page_translations(page_id, locale, title, slug, body, updated_at)
    SELECT id, 'tr', title, slug || '-tr', body, now() FROM pages`);
  await sql(`INSERT INTO page_blocks(page_id, type, position, schema_version, data, is_enabled, updated_at)
    SELECT id, 'RICH_TEXT', 0, 1, jsonb_build_object('sections', jsonb_build_array(jsonb_build_object('kind', 'PARAGRAPH', 'text', title))), true, now() FROM pages`);
  await sql(`INSERT INTO page_block_translations(block_id, locale, schema_version, data, updated_at)
    SELECT id, 'tr', 1, data, now() FROM page_blocks`);
  const author = (
    await sql(
      "INSERT INTO blog_authors(display_name, slug, updated_at) VALUES ('Benchmark Writer', 'perf-author', now()) RETURNING id",
    )
  ).rows[0].id;
  await sql(
    `INSERT INTO blog_posts(author_id, title, slug, updated_at)
    SELECT $1::uuid, CASE WHEN n % 250 = 0 THEN $2 ELSE $3 END, 'perf-post-' || n, now()
    FROM generate_series(1, $4::int) AS n`,
    [author, rare, common, size],
  );
  await sql(
    `INSERT INTO blog_revisions(post_id, number, state, working_slot, source_hash, snapshot,
      created_by_id, published_by_id, published_at, updated_at)
    SELECT id, 1, 'PUBLISHED', 1, repeat('a', 64), jsonb_build_object(
      'en', jsonb_build_object('title', title, 'slug', slug, 'excerpt', $1::text),
      'tr', jsonb_build_object('title', title, 'slug', slug || '-tr', 'excerpt', $1::text),
      'author', jsonb_build_object('displayName', 'Benchmark Writer'), 'categories', '[]'::jsonb, 'tags', '[]'::jsonb),
      $2::uuid, $2::uuid, now(), now() FROM blog_posts`,
    [common, randomUUID()],
  );
  await sql(`INSERT INTO blog_published_locales(post_id, locale, revision_id, slug, published_at)
    SELECT post_id, lang, id, snapshot -> lang ->> 'slug', published_at
    FROM blog_revisions CROSS JOIN (VALUES ('en'), ('tr')) AS locales(lang)`);
  for (const table of new Set([...branches.map((branch) => branch[1]), "blog_published_locales"])) {
    await sql(`VACUUM (ANALYZE) ${table}`);
  }
}

const ranked = `SELECT * FROM corp_ranked_search_candidates($1::text, $2::text, NULL::text, NULL::uuid, NULL::uuid) ORDER BY score DESC, kind, id`;
function percentile(values, p) {
  const sorted = [...values].sort((a, b) => a - b);
  return Number(sorted[Math.ceil(sorted.length * p) - 1].toFixed(2));
}

async function main() {
  await client.connect();
  try {
    await sql("SET statement_timeout = '30s'");
    await sql("SET lock_timeout = '5s'");
    await sql(`CREATE SCHEMA "${schema}"`);
    created = true;
    await sql(`SET search_path TO "${schema}", pg_catalog`);
    const names = (await readdir(migrations)).filter((name) => /^\d{14}_/.test(name)).sort();
    assert.ok(names.includes(target));
    for (const name of names.filter((name) => name <= target)) {
      await sql(await readFile(join(migrations, name, "migration.sql"), "utf8"));
    }
    await seed();
    for (const table of [
      "pages",
      "page_translations",
      "page_blocks",
      "page_block_translations",
      "blog_revisions",
    ]) {
      assert.equal(Number((await sql(`SELECT count(*) FROM ${table}`)).rows[0].count), size);
    }
    check(
      "Isolated migration replay and synthetic corpus: 1500 pages, blocks and blog revisions per locale",
    );
    await sql("SET statement_timeout = '15s'");
    for (const [index, table, vector, predicate, language] of branches) {
      const statement = `SELECT 1 FROM ${table} WHERE ${predicate} AND ${vector} @@ plainto_tsquery('pg_catalog.${language}'::regconfig, $1)`;
      const normal = await explain(statement, [rare]);
      assert.equal(normal.rows, size / 250, index);
      let diagnostic;
      await sql("SET enable_seqscan = off");
      try {
        diagnostic = await explain(statement, [rare]);
        assert.equal(diagnostic.rows, size / 250, index);
        assert.ok(diagnostic.indexes.includes(index), `${index} not present in diagnostic plan`);
      } finally {
        await sql("RESET enable_seqscan");
      }
      console.log("[SEARCH_PERFORMANCE_PLAN]", JSON.stringify({ index, normal, diagnostic }));
    }
    check(
      "All six GIN indexes usable in diagnostic plans; normal planner choices recorded separately",
    );
    for (const locale of ["en", "tr"]) {
      const expected = (await sql(ranked, [locale, rare])).rows;
      assert.equal(expected.length, (size / 250) * 2);
      assert.equal(new Set(expected.map((row) => `${row.kind}:${row.id}`)).size, expected.length);
      assert.deepEqual((await sql(ranked, [locale, rare])).rows, expected);
      assert.equal((await sql(ranked, [locale, common])).rows.length, 1001);
      assert.equal((await sql(ranked, [locale, "absentbenchmarkword"])).rows.length, 0);
    }
    check(
      "Ranked function: EN/TR correctness, deduplication, deterministic order and broad-query cap",
    );
    for (const locale of ["en", "tr"]) {
      for (const [label, term, count] of [
        ["selective", rare, 12],
        ["broad", common, 1001],
        ["empty", "absentbenchmarkword", 0],
      ]) {
        await sql(ranked, [locale, term]); // warm-up, not sampled
        const durations = [];
        for (let i = 0; i < samples; i++) {
          const started = performance.now();
          const result = await sql(ranked, [locale, term]);
          durations.push(performance.now() - started);
          assert.equal(result.rows.length, count);
        }
        console.log(
          "[SEARCH_PERFORMANCE_BENCHMARK]",
          JSON.stringify({
            locale,
            scenario: label,
            samples,
            rows: count,
            p50Ms: percentile(durations, 0.5),
            p95Ms: percentile(durations, 0.95),
            maxMs: percentile(durations, 1),
            plan: await explain(ranked, [locale, term]),
          }),
        );
      }
    }
    check(
      "72 measured SQL calls under the statement timeout; latency reported without hardware-specific SLA",
    );
    console.log(`[SEARCH_PERFORMANCE] ${passed}/4 checks passed`);
  } finally {
    try {
      await sql("ROLLBACK");
      await sql("RESET statement_timeout");
      if (created) await sql(`DROP SCHEMA "${schema}" CASCADE`);
    } finally {
      await client.end();
    }
  }
}
main().catch((error) => {
  console.error("[SEARCH_PERFORMANCE] FAIL", {
    completedChecks: passed,
    code: error.code,
    name: error.name,
    message: error.message,
  });
  process.exitCode = 1;
});
