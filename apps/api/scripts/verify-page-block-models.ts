import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { spawnSync } from "node:child_process";
import { Client } from "pg";
import { env } from "../src/config/env.js";
import { PAGE_BLOCK_TYPES } from "../src/modules/page-builder/block-domain.js";

let passed = 0;
function check(label: string): void {
  passed++;
  console.log(`[PAGE_BLOCK_MODELS] PASS: ${label}`);
}

async function main(): Promise<void> {
  const base = new URL(env.DATABASE_URL);
  assert.ok(
    env.NODE_ENV !== "production" &&
      ["postgresql:", "postgres:"].includes(base.protocol) &&
      ["localhost", "127.0.0.1", "[::1]"].includes(base.hostname) &&
      base.port === "5435" &&
      ["/corporate_web", "/corporate_web_test"].includes(base.pathname),
    "Local development database required",
  );
  const db = `corp_block_verify_${randomBytes(12).toString("hex")}`;
  assert.match(db, /^corp_block_verify_[a-f0-9]{24}$/);
  const maintenance = new URL(base);
  maintenance.pathname = "/postgres";
  const isolated = new URL(base);
  isolated.pathname = `/${db}`;
  const admin = new Client({
    connectionString: maintenance.toString(),
    connectionTimeoutMillis: 5000,
  });
  let created = false;
  try {
    await admin.connect();
    await admin.query(`CREATE DATABASE "${db}"`);
    created = true;
    const deploy = spawnSync(
      "pnpm",
      ["exec", "prisma", "migrate", "deploy", "--config", "prisma7.config.ts"],
      {
        env: { ...process.env, DATABASE_URL: isolated.toString() },
        encoding: "utf8",
        timeout: 120_000,
      },
    );
    assert.ok(!deploy.error && deploy.status === 0, "Isolated migration deployment failed");
    check("Full migration chain applied in isolated database");
    const client = new Client({
      connectionString: isolated.toString(),
      connectionTimeoutMillis: 5000,
      statement_timeout: 15000,
    });
    try {
      await client.connect();
      const first = randomUUID();
      const second = randomUUID();
      await client.query(
        "INSERT INTO pages (id,title,slug,body,updated_at) VALUES ($1,'Legacy page','legacy-page','Existing plain text',now()), ($2,'Other page','other-page','',now())",
        [first, second],
      );
      const insert = (pageId: string, type: string, position: number, data = "{}", version = 1) =>
        client.query<{ id: string; position: number }>(
          "INSERT INTO page_blocks (page_id,type,position,data,schema_version,updated_at) VALUES ($1,$2::page_block_type,$3,$4::jsonb,$5,now()) RETURNING id,position",
          [pageId, type, position, data, version],
        );
      const defaults = await client.query<{
        id: string;
        is_enabled: boolean;
        schema_version: number;
        created_at: Date;
      }>(
        "INSERT INTO page_blocks (page_id,type,position,data,updated_at) VALUES ($1,'HERO',0,'{}',now()) RETURNING id,is_enabled,schema_version,created_at",
        [first],
      );
      const block = defaults.rows[0];
      assert.ok(block);
      assert.match(block.id, /^[a-f0-9-]{36}$/);
      assert.equal(block.schema_version, 1);
      assert.equal(block.is_enabled, true);
      assert.ok(block.created_at instanceof Date);
      const legacy = await client.query<{ body: string }>("SELECT body FROM pages WHERE id=$1", [
        first,
      ]);
      assert.equal(legacy.rows[0]?.body, "Existing plain text");
      check("Block defaults and unchanged legacy page body");
      for (const [index, type] of PAGE_BLOCK_TYPES.entries()) {
        if (index === 0) continue;
        await insert(first, type, index);
      }
      const types = await client.query<{ type: string }>(
        "SELECT type FROM page_blocks WHERE page_id=$1 ORDER BY position",
        [first],
      );
      assert.deepEqual(
        types.rows.map((row) => row.type),
        [...PAGE_BLOCK_TYPES],
      );
      await assert.rejects(insert(first, "UNKNOWN", 90), { code: "22P02" });
      check("All nine block types accepted; unknown type rejected");
      await assert.rejects(insert(first, "HERO", 0), { code: "23505" });
      check("Duplicate position in the same page rejected");
      await insert(second, "HERO", 0);
      await insert(first, "HERO", 20);
      check("Positions scoped per page and repeated block types allowed");
      const ordered = await client.query<{ position: number }>(
        "SELECT position FROM page_blocks WHERE page_id=$1 ORDER BY position",
        [first],
      );
      assert.deepEqual(
        ordered.rows.map((row) => row.position),
        [0, 1, 2, 3, 4, 5, 6, 7, 8, 20],
      );
      check("Ordered reads and storage-level gaps");
      await assert.rejects(insert(randomUUID(), "HERO", 0), { code: "23503" });
      check("Missing parent rejected by foreign key");
      await assert.rejects(insert(first, "HERO", -1), { code: "23514" });
      await insert(first, "SPACER", 2_147_483_647);
      await assert.rejects(insert(first, "HERO", 2_147_483_648), { code: "22003" });
      check("Nonnegative integer position range enforced");
      await assert.rejects(insert(first, "HERO", 90, "{}", 0), { code: "23514" });
      await insert(first, "HERO", 90, "{}", 32767);
      await assert.rejects(insert(first, "HERO", 91, "{}", 32768), { code: "22003" });
      check("Positive smallint schema version enforced");
      for (const data of ["null", "[]", '"text"', "42", "true"]) {
        await assert.rejects(insert(first, "HERO", 91, data), { code: "23514" });
      }
      await assert.rejects(
        client.query("UPDATE page_blocks SET data=NULL WHERE id=$1", [block.id]),
        { code: "23502" },
      );
      await assert.rejects(insert(first, "HERO", 91, JSON.stringify({ text: "x".repeat(65536) })), {
        code: "23514",
      });
      // PostgreSQL JSONB output includes a space after the colon: 12 bytes overhead for {"text": "..."}.
      await insert(first, "HERO", 91, JSON.stringify({ text: "x".repeat(65524) }));
      const sized = await client.query<{ bytes: number }>(
        "SELECT octet_length(data::text) AS bytes FROM page_blocks WHERE page_id=$1 AND position=91",
        [first],
      );
      assert.equal(sized.rows[0]?.bytes, 65536);
      check("Object-only JSONB and 64 KiB textual boundary enforced");
      await client.query("DELETE FROM pages WHERE id=$1", [first]);
      const remaining = await client.query<{ page_id: string }>("SELECT page_id FROM page_blocks");
      assert.deepEqual(
        remaining.rows.map((row) => row.page_id),
        [second],
      );
      check("Page deletion cascades only to its own blocks");
    } finally {
      await client.end();
    }
  } finally {
    try {
      if (created) {
        await admin.query(`DROP DATABASE "${db}" WITH (FORCE)`);
        const remaining = await admin.query("SELECT 1 FROM pg_database WHERE datname=$1", [db]);
        assert.equal(remaining.rowCount, 0);
        check("Isolated database removed");
      }
    } finally {
      await admin.end();
    }
  }
  assert.equal(passed, 12);
  console.log(`[PAGE_BLOCK_MODELS] ${passed}/12 checks passed`);
}

main().catch((error: unknown) => {
  console.error("[PAGE_BLOCK_MODELS] FAIL", {
    completedChecks: passed,
    errorName: error instanceof Error ? error.name : "UnknownError",
    location:
      error instanceof Error
        ? error.stack?.match(/verify-page-block-models\.ts:\d+:\d+/)?.[0]
        : undefined,
  });
  process.exitCode = 1;
});
