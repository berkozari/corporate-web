import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { join } from "node:path";
import { Client } from "pg";
import { env } from "../src/config/env.js";

const migration = "20261215090000_publishing_foundation";
const migrations = fileURLToPath(new URL("../prisma/migrations/", import.meta.url));
const url = new URL(env.DATABASE_URL);
assert.ok(
  env.NODE_ENV !== "production" &&
    ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname) &&
    url.port === "5435" &&
    ["/corporate_web", "/corporate_web_test"].includes(url.pathname),
  "Local database only (port 5435)",
);
const schema = `revision_smoke_${randomUUID().replaceAll("-", "")}`;
const client = new Client({ connectionString: env.DATABASE_URL });
let created = false;
let passed = 0;
function check(message) {
  console.log(`[REVISION_MODELS] PASS ${++passed}: ${message}`);
}
async function reject(sql, params, code = "23514") {
  await assert.rejects(() => client.query(sql, params), { code });
}
async function apply(name) {
  await client.query(await readFile(join(migrations, name, "migration.sql"), "utf8"));
}

async function main() {
  await client.connect();
  try {
    await client.query(`CREATE SCHEMA "${schema}"`);
    created = true;
    // Never fall through to the real application's public schema.
    await client.query(`SET search_path TO "${schema}", pg_catalog`);
    const dirs = (await readdir(migrations)).filter((name) => /^\d{14}_/.test(name)).sort();
    assert.ok(dirs.includes(migration));
    for (const name of dirs.filter((name) => name < migration)) await apply(name);
    check("Replayed all pre-009 migrations in isolated schema");

    const draftId = randomUUID();
    const liveId = randomUUID();
    const blockId = randomUUID();
    const disabledId = randomUUID();
    const assetId = randomUUID();
    const published = new Date("2026-01-01T12:00:00.000Z");
    const hero = { title: "English hero", description: "", mediaId: assetId, button: null };
    const heroTr = { ...hero, title: "Türkçe başlık" };
    await client.query(
      `INSERT INTO pages(id,title,slug,status,published_at,updated_at)
      VALUES ($1,'Draft','draft-fixture','DRAFT',NULL,now()),
             ($2,'Live','live-fixture','PUBLISHED',$3,now())`,
      [draftId, liveId, published],
    );
    await client.query(
      `INSERT INTO page_translations(page_id,locale,title,slug,body,seo_title,updated_at)
      VALUES ($1,'tr','Türkçe','canli-fixture','Türkçe içerik','Türkçe SEO',now())`,
      [liveId],
    );
    await client.query(
      `INSERT INTO page_blocks(id,page_id,type,position,data,is_enabled,updated_at)
      VALUES ($1,$3,'HERO',0,$4::jsonb,TRUE,now()), ($2,$3,'SPACER',1,'{"size":"MD"}',FALSE,now())`,
      [blockId, disabledId, liveId, JSON.stringify(hero)],
    );
    await client.query(
      `INSERT INTO page_block_translations(block_id,locale,data,updated_at)
      VALUES ($1,'tr',$2::jsonb,now())`,
      [blockId, JSON.stringify(heroTr)],
    );
    await client.query(
      `INSERT INTO media_assets(id,original_filename,upload_key,storage_key,kind,status,
      expected_mime_type,expected_size_bytes,mime_type,size_bytes,checksum_sha256,upload_expires_at,updated_at)
      VALUES ($1,'fixture.png',$2,$3,'IMAGE','READY','image/png',10,'image/png',10,$4,now(),now())`,
      [assetId, `media/staging/${assetId}`, `media/originals/${assetId}`, "a".repeat(64)],
    );
    const keys = [
      `page:${liveId}:cover`,
      `page:${liveId}:block:${blockId}`,
      `page:${liveId}:block:${blockId}:locale:tr`,
    ];
    for (const key of keys)
      await client.query("INSERT INTO media_references(media_asset_id,owner_key) VALUES ($1,$2)", [
        assetId,
        key,
      ]);

    const legacy = async () => {
      const result = {};
      for (const table of [
        "pages",
        "page_translations",
        "page_blocks",
        "page_block_translations",
        "media_references",
        "media_assets",
      ]) {
        // Table identifiers come from this fixed allowlist, not input.
        result[table] = (
          await client.query(`SELECT to_jsonb(t) AS row FROM ${table} t ORDER BY to_jsonb(t)::text`)
        ).rows;
      }
      return result;
    };
    const before = await legacy();
    await apply(migration);
    assert.deepEqual(await legacy(), before);
    check("Actual migration preserves all existing page, translation, block and media rows");

    const rows = (await client.query("SELECT * FROM page_revisions ORDER BY state")).rows;
    assert.equal(rows.length, 2);
    const draft = rows.find((row) => row.page_id === draftId);
    const live = rows.find((row) => row.page_id === liveId);
    assert.ok(draft && live);
    assert.equal(draft.state, "DRAFT");
    assert.equal(live.state, "PUBLISHED");
    assert.ok(rows.every((row) => row.legacy_baseline && row.number === 1));
    assert.equal(live.published_at.toISOString(), published.toISOString());
    assert.equal(draft.published_at, null);
    assert.ok(rows.every((row) => row.source_updated_at instanceof Date));
    assert.deepEqual(draft.snapshot.translations, []);
    assert.deepEqual(draft.snapshot.blocks, []);
    check("Draft and published baseline imported without fabricating approval");

    assert.deepEqual(live.snapshot.page, {
      title: "Live",
      slug: "live-fixture",
      body: "",
      seoTitle: null,
      seoDescription: null,
    });
    assert.deepEqual(live.snapshot.translations, [
      {
        locale: "tr",
        title: "Türkçe",
        slug: "canli-fixture",
        body: "Türkçe içerik",
        seoTitle: "Türkçe SEO",
        seoDescription: null,
      },
    ]);
    assert.deepEqual(live.snapshot.blocks, [
      {
        sourceBlockId: blockId,
        type: "HERO",
        position: 0,
        schemaVersion: 1,
        data: hero,
        isEnabled: true,
        translations: [{ locale: "tr", schemaVersion: 1, data: heroTr }],
      },
      {
        sourceBlockId: disabledId,
        type: "SPACER",
        position: 1,
        schemaVersion: 1,
        data: { size: "MD" },
        isEnabled: false,
        translations: [],
      },
    ]);
    assert.deepEqual(
      live.snapshot.mediaReferences.map((ref) => ref.ownerKey).sort(),
      [...keys].sort(),
    );
    assert.ok(live.snapshot.mediaReferences.every((ref) => ref.mediaAssetId === assetId));
    check("Exact multilingual snapshot, ordering, disabled blocks and reference IDs");

    const events = (await client.query("SELECT * FROM publication_events")).rows;
    assert.equal(events.length, 2);
    assert.ok(
      events.every(
        (row) =>
          row.action === "IMPORT_BASELINE" && row.from_state === null && row.actor_id === null,
      ),
    );
    check("Import events distinguish migration from human publication");

    await reject(
      "UPDATE page_revisions SET snapshot = snapshot || '{\"changed\":true}' WHERE id=$1",
      [draft.id],
    );
    await reject("UPDATE page_revisions SET state='DRAFT', published_at=NULL WHERE id=$1", [
      live.id,
    ]);
    check("Both imported baselines are immutable on update");

    const snapshot = JSON.stringify(live.snapshot);
    const insert =
      "INSERT INTO page_revisions(page_id,number,snapshot,updated_at) VALUES ($1,$2,$3::jsonb,now()) RETURNING id";
    await reject(insert, [liveId, 1, snapshot], "23505");
    await reject(insert, [liveId, 0, snapshot]);
    await reject(insert, [liveId, 2, "{}"]);
    await reject(insert, [randomUUID(), 2, snapshot], "23503");
    await reject(
      "INSERT INTO page_revisions(page_id,number,snapshot,state,published_at,updated_at) VALUES ($1,2,$2::jsonb,'PUBLISHED',now(),now())",
      [liveId, snapshot],
    );
    const revisionId = (await client.query(insert, [liveId, 2, snapshot])).rows[0].id;
    check("Unique revision number, positive number, snapshot shape, foreign key and initial state");

    const state = (value) =>
      client.query("UPDATE page_revisions SET state=$2, updated_at=now() WHERE id=$1", [
        revisionId,
        value,
      ]);
    await reject("UPDATE page_revisions SET state='PUBLISHED', published_at=now() WHERE id=$1", [
      revisionId,
    ]);
    await client.query(
      "UPDATE page_revisions SET snapshot=jsonb_set(snapshot,'{page,title}','\"New title\"') WHERE id=$1",
      [revisionId],
    );
    await state("IN_REVIEW");
    await reject(
      "UPDATE page_revisions SET snapshot=jsonb_set(snapshot,'{page,title}','\"Illegal edit\"') WHERE id=$1",
      [revisionId],
    );
    await reject(
      "UPDATE page_revisions SET state='DRAFT',snapshot=jsonb_set(snapshot,'{page,title}','\"Illegal combined edit\"') WHERE id=$1",
      [revisionId],
    );
    await state("DRAFT");
    await state("IN_REVIEW");
    await state("APPROVED");
    await reject("UPDATE page_revisions SET state='SCHEDULED' WHERE id=$1", [revisionId]);
    await client.query(
      "UPDATE page_revisions SET state='SCHEDULED',scheduled_at=now()+interval '1 hour' WHERE id=$1",
      [revisionId],
    );
    await reject(
      "UPDATE page_revisions SET scheduled_at=scheduled_at+interval '1 hour' WHERE id=$1",
      [revisionId],
    );
    await client.query("UPDATE page_revisions SET state='APPROVED',scheduled_at=NULL WHERE id=$1", [
      revisionId,
    ]);
    await client.query(
      "UPDATE page_revisions SET state='PUBLISHED',published_at=now() WHERE id=$1",
      [revisionId],
    );
    await reject("UPDATE page_revisions SET number=3 WHERE id=$1", [revisionId]);
    await reject(
      "UPDATE page_revisions SET snapshot=jsonb_set(snapshot,'{page,title}','\"Illegal\"') WHERE id=$1",
      [revisionId],
    );
    check("State transitions, edit freeze, scheduling timestamps and published update guard");

    await reject(
      "INSERT INTO publication_events(revision_id,action,from_state,to_state) VALUES ($1,'APPROVE','DRAFT','APPROVED')",
      [revisionId],
    );
    await reject(
      "INSERT INTO publication_events(revision_id,action,to_state) VALUES ($1,'APPROVE','APPROVED')",
      [revisionId],
    );
    await client.query(
      "INSERT INTO publication_events(revision_id,action,from_state,to_state) VALUES ($1,'PUBLISH_NOW','APPROVED','PUBLISHED')",
      [revisionId],
    );
    check("Event transition shape and foreign-key-backed history");

    await client.query("DELETE FROM pages WHERE id=$1", [draftId]);
    assert.equal(
      (
        await client.query("SELECT count(*)::int AS count FROM page_revisions WHERE page_id=$1", [
          draftId,
        ])
      ).rows[0].count,
      0,
    );
    assert.equal(
      (
        await client.query(
          "SELECT count(*)::int AS count FROM publication_events WHERE revision_id=$1",
          [draft.id],
        )
      ).rows[0].count,
      0,
    );
    assert.equal(
      (await client.query("SELECT count(*)::int AS count FROM media_references")).rows[0].count,
      keys.length,
    );
    check("Legacy page deletion compatibility and no extra media references");
    assert.equal(passed, 10);
    console.log(`[REVISION_MODELS] ${passed}/10 checks passed`);
  } finally {
    try {
      if (created) {
        await client.query("ROLLBACK");
        await client.query("SET search_path TO pg_catalog");
        await client.query(`DROP SCHEMA "${schema}" CASCADE`);
        console.log("[REVISION_MODELS] Isolated schema removed");
      }
    } finally {
      await client.end();
    }
  }
}
main().catch((error) => {
  console.error("[REVISION_MODELS] FAIL", {
    completedChecks: passed,
    errorName: error?.name,
    sqlState: error?.code,
    constraint: error?.constraint,
    message: error?.message,
  });
  process.exitCode = 1;
});
