import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { spawnSync } from "node:child_process";
import { Client } from "pg";
import { env } from "../src/config/env.js";
import { createMediaIdentity } from "../src/modules/media/media-domain.js";

let passed = 0;
function check(label: string) {
  passed++;
  console.log(`[MEDIA_MODELS] PASS: ${label}`);
}

async function main() {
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
  const db = `corp_media_verify_${randomBytes(12).toString("hex")}`;
  assert.match(db, /^corp_media_verify_[a-f0-9]{24}$/);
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
    const client = new Client({ connectionString: isolated.toString() });
    await client.connect();
    try {
      const userId = randomUUID();
      await client.query(
        "INSERT INTO users (id,email,password_hash,display_name,updated_at) VALUES ($1,$2,$3,$4,now())",
        [userId, `${userId}@example.invalid`, "non-login-fixture", "Media verification"],
      );
      const asset = createMediaIdentity();
      const insert = `INSERT INTO media_assets (id,uploaded_by_id,original_filename,upload_key,storage_key,kind,expected_mime_type,expected_size_bytes,upload_expires_at,updated_at) VALUES ($1,$2,'fixture.png',$3,$4,'IMAGE','image/png',$5,now()+interval '10 minutes',now()) RETURNING status`;
      const args = [asset.id, userId, asset.uploadKey, asset.storageKey, "1024"];
      const inserted = await client.query<{ status: string }>(insert, args);
      assert.equal(inserted.rows[0]?.status, "PENDING_UPLOAD");
      check("Asset default state and user relation");
      await assert.rejects(client.query(insert, args), { code: "23505" });
      check("Duplicate identity rejected");
      const invalid = createMediaIdentity();
      await assert.rejects(
        client.query(insert, [invalid.id, userId, invalid.uploadKey, invalid.storageKey, "0"]),
        { code: "23514" },
      );
      check("Non-positive size rejected");
      await assert.rejects(
        client.query(insert, [invalid.id, userId, "../invalid", invalid.storageKey, "1"]),
        { code: "23514" },
      );
      check("Invalid storage key rejected");
      await assert.rejects(
        client.query("UPDATE media_assets SET status='READY' WHERE id=$1", [asset.id]),
        { code: "23514" },
      );
      check("READY requires verified metadata");
      await assert.rejects(
        client.query("UPDATE media_assets SET width=10 WHERE id=$1", [asset.id]),
        { code: "23514" },
      );
      check("Incomplete dimensions rejected");
      await assert.rejects(
        client.query("UPDATE media_assets SET checksum_sha256='invalid' WHERE id=$1", [asset.id]),
        { code: "23514" },
      );
      check("Invalid checksum rejected");
      await client.query(
        "UPDATE media_assets SET status='READY', mime_type='image/png', size_bytes=1024, checksum_sha256=$2,width=32,height=32 WHERE id=$1",
        [asset.id, "a".repeat(64)],
      );
      const ready = await client.query<{ status: string }>(
        "SELECT status FROM media_assets WHERE id=$1",
        [asset.id],
      );
      assert.equal(ready.rows[0]?.status, "READY");
      check("Verified metadata accepted");
      await client.query("DELETE FROM users WHERE id=$1", [userId]);
      const retained = await client.query<{ uploaded_by_id: string | null }>(
        "SELECT uploaded_by_id FROM media_assets WHERE id=$1",
        [asset.id],
      );
      assert.equal(retained.rows[0]?.uploaded_by_id, null);
      check("User deletion retains media metadata");
      await assert.rejects(
        client.query("UPDATE media_assets SET status='DELETED' WHERE id=$1", [asset.id]),
        { code: "23514" },
      );
      await client.query("UPDATE media_assets SET status='DELETED', deleted_at=now() WHERE id=$1", [
        asset.id,
      ]);
      check("Deleted timestamp invariant");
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
  console.log(`[MEDIA_MODELS] ${passed}/12 checks passed`);
}

main().catch((error: unknown) => {
  console.error("[MEDIA_MODELS] FAIL", {
    errorName: error instanceof Error ? error.name : "UnknownError",
    completedChecks: passed,
  });
  process.exitCode = 1;
});
