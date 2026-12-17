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
let checks = 0;
let started = false;
const actorId = randomUUID(),
  requestId = randomUUID(),
  resourceId = randomUUID();
function pass(label) {
  checks++;
  console.log(`[AUDIT_DB] PASS: ${label}`);
}
async function rejects(sql, values, code, constraint) {
  await db.query("SAVEPOINT audit_invalid");
  try {
    await assert.rejects(
      db.query(sql, values),
      (error) => error.code === code && error.constraint === constraint,
    );
  } finally {
    await db.query("ROLLBACK TO SAVEPOINT audit_invalid");
    await db.query("RELEASE SAVEPOINT audit_invalid");
  }
}
const sql = `INSERT INTO audit_logs (request_id,actor_id,actor_role,permissions,method,route_pattern,resource_id,status_code) VALUES ($1,$2,'ADMIN',$3,$4,'/admin/pages/:id',$5,$6) RETURNING id,request_id,actor_id,permissions,status_code`;
const values = (
  rid = requestId,
  permissions = ["pages:update"],
  method = "PATCH",
  status = 200,
) => [rid, actorId, permissions, method, resourceId, status];
try {
  await db.connect();
  await db.query("BEGIN");
  started = true;
  const inserted = (await db.query(sql, values())).rows[0];
  assert.equal(inserted.request_id, requestId);
  assert.equal(inserted.actor_id, actorId);
  assert.deepEqual(inserted.permissions, ["pages:update"]);
  assert.ok(inserted.id);
  pass("audit row defaults and projection");
  await rejects(sql, values(), "23505", "uq_audit_logs_request_id");
  pass("duplicate request id rejected");
  await rejects(sql, values(randomUUID(), [], "PATCH"), "23514", "ck_audit_logs_permissions");
  pass("empty permission list rejected");
  await rejects(sql, values(randomUUID(), null), "23514", "ck_audit_logs_permissions");
  pass("null permission list rejected");
  await rejects(
    sql,
    values(randomUUID(), ["pages:update"], "GET"),
    "23514",
    "ck_audit_logs_method",
  );
  pass("non-mutation method rejected");
  await rejects(
    sql,
    values(randomUUID(), ["pages:update"], "PATCH", 500),
    "23514",
    "ck_audit_logs_status",
  );
  pass("non-success status rejected");
  const event = (
    await db.query(
      "INSERT INTO analytics_events (kind,locale,content_id) VALUES ('PAGE_VIEW','tr',$1) RETURNING id,kind,locale",
      [resourceId],
    )
  ).rows[0];
  assert.ok(event.id);
  assert.equal(event.locale, "tr");
  assert.equal(event.kind, "PAGE_VIEW");
  pass("analytics event defaults");
  await rejects(
    "INSERT INTO analytics_events (kind,locale) VALUES ('PAGE_VIEW',$1)",
    ["de"],
    "23514",
    "ck_analytics_events_locale",
  );
  pass("invalid locale rejected");
  const rows = await db.query(
    "SELECT request_id FROM audit_logs WHERE actor_id=$1 AND permissions @> ARRAY['pages:update']::text[] ORDER BY occurred_at DESC,id DESC",
    [actorId],
  );
  assert.deepEqual(rows.rows, [{ request_id: requestId }]);
  pass("actor/permission filter");
  await db.query("ROLLBACK");
  started = false;
  assert.equal(
    (await db.query("SELECT count(*)::int AS n FROM audit_logs WHERE request_id=$1", [requestId]))
      .rows[0].n,
    0,
  );
  pass("rollback leaves no fixture");
  console.log(`[AUDIT_DB] PASS: ${checks}/${checks} checks`);
} finally {
  if (started) await db.query("ROLLBACK");
  await db.end();
}
