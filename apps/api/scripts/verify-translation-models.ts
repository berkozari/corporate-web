import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { spawnSync } from "node:child_process";
import { URL } from "node:url";
import { Client } from "pg";
import { env } from "../src/config/env.js";

let passed = 0;

function check(label: string): void {
  passed++;
  console.log(`[TRANSLATION_MODELS] PASS: ${label}`);
}

async function main(): Promise<void> {
  const base = new URL(env.DATABASE_URL);

  assert.ok(
    env.NODE_ENV !== "production" &&
      ["postgres:", "postgresql:"].includes(base.protocol) &&
      ["localhost", "127.0.0.1", "[::1]"].includes(base.hostname) &&
      base.port === "5435" &&
      ["/corporate_web", "/corporate_web_test"].includes(base.pathname),
    "Local development database required",
  );

  const db = `corp_locale_verify_${randomBytes(12).toString("hex")}`;

  assert.match(db, /^corp_locale_verify_[a-f0-9]{24}$/);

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
        env: {
          ...process.env,
          DATABASE_URL: isolated.toString(),
        },
        encoding: "utf8",
        timeout: 120_000,
      },
    );

    assert.ok(!deploy.error && deploy.status === 0, "Isolated migration deployment failed");

    check("Full migration chain applied");

    const client = new Client({
      connectionString: isolated.toString(),
      connectionTimeoutMillis: 5000,
      statement_timeout: 15000,
    });

    try {
      await client.connect();

      const first = randomUUID();
      const second = randomUUID();
      const block = randomUUID();
      const otherBlock = randomUUID();

      await client.query(
        `INSERT INTO pages
          (id, title, slug, body, updated_at)
         VALUES
          ($1, 'About', 'about', 'English content', now()),
          ($2, 'Contact', 'contact', '', now())`,
        [first, second],
      );

      await client.query(
        `INSERT INTO page_blocks
          (id, page_id, type, position, data, updated_at)
         VALUES
          ($1, $2, 'SPACER', 0, '{"size":"MD"}', now()),
          ($3, $4, 'SPACER', 0, '{"size":"LG"}', now())`,
        [block, first, otherBlock, second],
      );

      const insertPage = (
        pageId: string,
        locale: string,
        slug: string,
        title = "Hakkımızda",
        body = "",
      ) =>
        client.query(
          `INSERT INTO page_translations
            (page_id, locale, slug, title, body, updated_at)
           VALUES ($1, $2, $3, $4, $5, now())`,
          [pageId, locale, slug, title, body],
        );

      const insertBlock = (blockId: string, locale: string, data = '{"size":"MD"}', version = 1) =>
        client.query(
          `INSERT INTO page_block_translations
            (block_id, locale, data, schema_version, updated_at)
           VALUES ($1, $2, $3::jsonb, $4, now())`,
          [blockId, locale, data, version],
        );

      await insertPage(first, "tr", "hakkimizda");
      await insertBlock(block, "tr");

      check("Valid page and block translations accepted");

      await assert.rejects(insertPage(first, "tr", "different-slug"), { code: "23505" });

      await assert.rejects(insertBlock(block, "tr"), { code: "23505" });

      check("Duplicate owner and locale rejected");

      await assert.rejects(insertPage(second, "tr", "hakkimizda"), { code: "23505" });

      check("Duplicate localized slug rejected");

      for (const locale of ["en", "de", "TR", ""]) {
        await assert.rejects(insertPage(second, locale, "iletisim"), { code: "23514" });

        await assert.rejects(insertBlock(otherBlock, locale), { code: "23514" });
      }

      check("Default and unsupported translation locales rejected");

      await assert.rejects(insertPage(second, "tr", "Invalid Slug"), { code: "23514" });

      await assert.rejects(insertPage(second, "tr", "iletisim", "   "), { code: "23514" });

      await assert.rejects(insertPage(second, "tr", "iletisim", "İletişim", "x".repeat(100001)), {
        code: "23514",
      });

      check("Page title, slug and body constraints enforced");

      await assert.rejects(insertBlock(otherBlock, "tr", "[]"), { code: "23514" });

      await assert.rejects(
        insertBlock(otherBlock, "tr", JSON.stringify({ text: "x".repeat(65536) })),
        { code: "23514" },
      );

      await assert.rejects(insertBlock(otherBlock, "tr", "{}", 0), { code: "23514" });

      check("Block JSONB and schema version constraints enforced");

      await assert.rejects(insertPage(randomUUID(), "tr", "missing-page"), { code: "23503" });

      await assert.rejects(insertBlock(randomUUID(), "tr"), { code: "23503" });

      check("Missing parent records rejected");

      await insertPage(second, "tr", "about", "İletişim");
      await insertBlock(otherBlock, "tr");

      check("Default and translated slug namespaces independent");

      const legacy = await client.query<{
        title: string;
        slug: string;
        body: string;
      }>("SELECT title, slug, body FROM pages WHERE id = $1", [first]);

      assert.deepEqual(legacy.rows[0], {
        title: "About",
        slug: "about",
        body: "English content",
      });

      check("Default content preserved");

      await client.query("DELETE FROM page_blocks WHERE id = $1", [block]);

      const deletedBlock = await client.query(
        `SELECT block_id FROM page_block_translations
         WHERE block_id = $1`,
        [block],
      );

      assert.equal(deletedBlock.rowCount, 0);

      check("Block translation cascade verified");

      await client.query("DELETE FROM pages WHERE id = $1", [second]);

      const remainingPages = await client.query("SELECT page_id FROM page_translations");

      assert.deepEqual(
        remainingPages.rows.map((row) => row.page_id),
        [first],
      );

      const remainingBlocks = await client.query("SELECT block_id FROM page_block_translations");

      assert.equal(remainingBlocks.rowCount, 0);

      check("Page cascade and parent isolation verified");
    } finally {
      await client.end();
    }
  } finally {
    try {
      if (created) {
        await admin.query(`DROP DATABASE "${db}" WITH (FORCE)`);

        const remaining = await admin.query("SELECT 1 FROM pg_database WHERE datname = $1", [db]);

        assert.equal(remaining.rowCount, 0);

        check("Isolated database removed");
      }
    } finally {
      await admin.end();
    }
  }

  assert.equal(passed, 13);
  console.log(`[TRANSLATION_MODELS] ${passed}/13 checks passed`);
}

main().catch((error: unknown) => {
  console.error("[TRANSLATION_MODELS] FAIL", {
    completedChecks: passed,
    errorName: error instanceof Error ? error.name : "UnknownError",
    location:
      error instanceof Error
        ? error.stack?.match(/verify-translation-models\.ts:\d+:\d+/)?.[0]
        : undefined,
  });

  process.exitCode = 1;
});
