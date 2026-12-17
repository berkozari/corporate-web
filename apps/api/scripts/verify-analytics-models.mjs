import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import pg from "pg";
import { env } from "../src/config/env.js";
const url = new URL(env.DATABASE_URL);
assert.notEqual(env.NODE_ENV, "production");
assert.ok(["localhost", "127.0.0.1", "[::1]"].includes(url.hostname));
assert.equal(url.port, "5435");
assert.ok(["/corporate_web", "/corporate_web_test"].includes(url.pathname));
const db = new pg.Client({
  connectionString: env.DATABASE_URL,
  connectionTimeoutMillis: 10000,
  statement_timeout: 15000,
});
const id = randomUUID();
const content = randomUUID();
let checks = 0;
function pass(label) {
  checks++;
  console.log(`[ANALYTICS_DB] PASS: ${label}`);
}
const insert = `INSERT INTO analytics_events (id,kind,locale,page_category,referrer,content_id) VALUES ($1,$2,'en',$3,$4,$5) ON CONFLICT (id) DO NOTHING`;
async function invalid(kind, category, referrer, contentId) {
  await db.query("SAVEPOINT invalid_event");
  try {
    await assert.rejects(
      db.query(insert, [randomUUID(), kind, category, referrer, contentId]),
      (error) => error.code === "23514" && error.constraint === "ck_analytics_events_category",
    );
  } finally {
    await db.query("ROLLBACK TO SAVEPOINT invalid_event");
    await db.query("RELEASE SAVEPOINT invalid_event");
  }
}
let started = false;
try {
  await db.connect();
  await db.query("BEGIN");
  started = true;
  assert.equal((await db.query(insert, [id, "PAGE_VIEW", "HOME", "DIRECT", null])).rowCount, 1);
  pass("page view");
  assert.equal((await db.query(insert, [id, "PAGE_VIEW", "HOME", "DIRECT", null])).rowCount, 0);
  pass("duplicate event ignored");
  assert.equal(
    (await db.query(insert, [randomUUID(), "PAGE_VIEW", "CMS_PAGE", "INTERNAL", content])).rowCount,
    1,
  );
  pass("content dimension");
  assert.equal(
    (await db.query(insert, [randomUUID(), "CONTACT_SUBMITTED", "CONTACT", null, null])).rowCount,
    1,
  );
  pass("contact conversion");
  assert.equal(
    (
      await db.query(insert, [
        randomUUID(),
        "JOB_APPLICATION_SUBMITTED",
        "CAREER_DETAIL",
        null,
        content,
      ])
    ).rowCount,
    1,
  );
  pass("career conversion");
  await invalid("PAGE_VIEW", "CMS_PAGE", "INTERNAL", null);
  pass("missing content rejected");
  await invalid("PAGE_VIEW", "HOME", null, null);
  pass("missing referrer rejected");
  await invalid("CONTACT_SUBMITTED", "HOME", null, null);
  pass("invalid conversion rejected");
  await db.query("ROLLBACK");
  started = false;
  assert.equal(
    (await db.query("SELECT count(*)::int AS n FROM analytics_events WHERE id=$1", [id])).rows[0].n,
    0,
  );
  pass("rollback leaves no fixture");
  console.log(`[ANALYTICS_DB] PASS: ${checks}/${checks} checks`);
} finally {
  if (started) await db.query("ROLLBACK");
  await db.end();
}
