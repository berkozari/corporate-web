import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { spawnSync } from "node:child_process";
import { Client } from "pg";
import { env } from "../src/config/env.js";

let passed = 0;
function check(label: string): void {
  passed++;
  console.log(`[PAGE_MODELS] PASS: ${label}`);
}

async function main(): Promise<void> {
  const base = new URL(env.DATABASE_URL);
  assert.ok(
    env.NODE_ENV !== "production" &&
      ["localhost", "127.0.0.1", "[::1]"].includes(base.hostname) &&
      base.port === "5435",
    "Local development database required",
  );
  assert.ok(
    ["corporate_web", "corporate_web_test"].includes(base.pathname.slice(1)),
    "Expected corporate-web database",
  );
  const db = `corp_page_verify_${randomBytes(12).toString("hex")}`;
  assert.match(db, /^corp_page_verify_[a-f0-9]{24}$/);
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
      const userId = randomUUID();
      await client.query(
        "INSERT INTO users (id,email,password_hash,display_name,updated_at) VALUES ($1,$2,$3,$4,now())",
        [userId, `${userId}@example.invalid`, "non-login-fixture", "Page verification"],
      );
      const inserted = await client.query<{
        id: string;
        status: string;
        body: string;
        published_at: Date | null;
        created_by_id: string;
        updated_by_id: string;
      }>(
        "INSERT INTO pages (title,slug,created_by_id,updated_by_id,updated_at) VALUES ('About us','about-us',$1,$1,now()) RETURNING id,status,body,published_at,created_by_id,updated_by_id",
        [userId],
      );
      const page = inserted.rows[0];
      assert.ok(page);
      assert.match(page.id, /^[a-f0-9-]{36}$/);
      assert.equal(page.status, "DRAFT");
      assert.equal(page.body, "");
      assert.equal(page.published_at, null);
      assert.equal(page.created_by_id, userId);
      assert.equal(page.updated_by_id, userId);
      check("Draft defaults and author relations");
      await assert.rejects(
        client.query(
          "INSERT INTO pages (title,slug,updated_at) VALUES ('Duplicate','about-us',now())",
        ),
        { code: "23505" },
      );
      check("Duplicate slug rejected");
      for (const slug of ["About", "a--b", "a/b", "a\n", "", "-a", "şirket"]) {
        await assert.rejects(
          client.query("INSERT INTO pages (title,slug,updated_at) VALUES ('Invalid',$1,now())", [
            slug,
          ]),
          { code: "23514" },
        );
      }
      check("Noncanonical slugs rejected");
      await assert.rejects(client.query("UPDATE pages SET title='   ' WHERE id=$1", [page.id]), {
        code: "23514",
      });
      check("Blank title rejected");
      await assert.rejects(
        client.query("UPDATE pages SET body=repeat('x',100001) WHERE id=$1", [page.id]),
        { code: "23514" },
      );
      check("Body size constraint enforced");
      await assert.rejects(
        client.query("UPDATE pages SET status='PUBLISHED' WHERE id=$1", [page.id]),
        { code: "23514" },
      );
      await assert.rejects(
        client.query("UPDATE pages SET published_at=now() WHERE id=$1", [page.id]),
        { code: "23514" },
      );
      check("Inconsistent publication rejected");
      await client.query("UPDATE pages SET status='PUBLISHED',published_at=now() WHERE id=$1", [
        page.id,
      ]);
      const published = await client.query<{ status: string; published_at: Date }>(
        "SELECT status,published_at FROM pages WHERE id=$1",
        [page.id],
      );
      assert.equal(published.rows[0]?.status, "PUBLISHED");
      assert.ok(published.rows[0]?.published_at instanceof Date);
      check("Valid publish accepted");
      await client.query("UPDATE pages SET status='DRAFT',published_at=NULL WHERE id=$1", [
        page.id,
      ]);
      const draft = await client.query<{ status: string; published_at: Date | null }>(
        "SELECT status,published_at FROM pages WHERE id=$1",
        [page.id],
      );
      assert.equal(draft.rows[0]?.status, "DRAFT");
      assert.equal(draft.rows[0]?.published_at, null);
      check("Valid unpublish accepted");
      await assert.rejects(
        client.query("UPDATE pages SET updated_by_id=$2 WHERE id=$1", [page.id, randomUUID()]),
        { code: "23503" },
      );
      check("Missing author foreign key rejected");
      await client.query("DELETE FROM users WHERE id=$1", [userId]);
      const retained = await client.query<{
        created_by_id: string | null;
        updated_by_id: string | null;
      }>("SELECT created_by_id,updated_by_id FROM pages WHERE id=$1", [page.id]);
      assert.equal(retained.rowCount, 1);
      assert.equal(retained.rows[0]?.created_by_id, null);
      assert.equal(retained.rows[0]?.updated_by_id, null);
      check("User deletion preserves page and clears both relations");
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
  console.log(`[PAGE_MODELS] ${passed}/12 checks passed`);
}

main().catch((error: unknown) => {
  console.error("[PAGE_MODELS] FAIL", {
    errorName: error instanceof Error ? error.name : "UnknownError",
    completedChecks: passed,
  });
  process.exitCode = 1;
});
