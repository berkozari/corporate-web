import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { join } from "node:path";
import { Client } from "pg";
import { env } from "../src/config/env.js";
const url = new URL(env.DATABASE_URL);
assert.ok(
  env.NODE_ENV !== "production" &&
    ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname) &&
    url.port === "5435" &&
    ["/corporate_web", "/corporate_web_test"].includes(url.pathname),
  "Local database only",
);
const schema = `email_outbox_smoke_${randomUUID().replaceAll("-", "")}`;
const migrations = fileURLToPath(new URL("../prisma/migrations/", import.meta.url));
const target = "20261216120000_email_outbox";
const client = new Client({ connectionString: env.DATABASE_URL });
let passed = 0;
const check = (label) => console.log(`[EMAIL_OUTBOX_MODELS] PASS ${++passed}: ${label}`);
const row = async (sql, args = []) => (await client.query(sql, args)).rows[0];
const reject = (sql, args = [], code = "23514") =>
  assert.rejects(() => client.query(sql, args), { code });
async function main() {
  await client.connect();
  let created = false;
  try {
    await client.query(`CREATE SCHEMA "${schema}"`);
    created = true;
    await client.query(`SET search_path TO "${schema}", pg_catalog`);
    const names = (await readdir(migrations))
      .filter((name) => /^\d{14}_/.test(name) && name <= target)
      .sort();
    assert.equal(names.length, 24);
    assert.equal(names.at(-1), target);
    for (const name of names)
      await client.query(await readFile(join(migrations, name, "migration.sql"), "utf8"));
    assert.equal(
      (
        await row(
          "SELECT count(*)::int AS n FROM pg_indexes WHERE schemaname=$1 AND tablename='email_outbox' AND indexname IN ('idx_email_outbox_due','idx_email_outbox_lease','uq_email_outbox_contact_kind','uq_email_outbox_application_kind')",
          [schema],
        )
      ).n,
      4,
    );
    check("24 migrations and outbox indexes");
    const contact = await row(
      "INSERT INTO contact_submissions (full_name,email,locale,privacy_notice_version,subject,message,updated_at) VALUES ('Fixture','fixture@example.invalid','en','v1','Subject','Message',now()) RETURNING id",
    );
    const job = await row(
      "INSERT INTO job_openings (title,slug,department,location,employment_type,workplace_type,updated_at) VALUES ('Fixture','fixture','Engineering','Istanbul','FULL_TIME','REMOTE',now()) RETURNING id",
    );
    const application = await row(
      "INSERT INTO job_applications (job_id,full_name,email,locale,privacy_notice_version,updated_at) VALUES ($1,'Fixture','fixture@example.invalid','tr','v1',now()) RETURNING id",
      [job.id],
    );
    const insert =
      "INSERT INTO email_outbox (contact_id,application_id,kind,locale,updated_at) VALUES ($1,$2,$3,$4,now()) RETURNING *";
    const item = await row(insert, [contact.id, null, "CONTACT_ADMIN_NOTIFICATION", "en"]);
    assert.equal(item.status, "PENDING");
    assert.equal(item.generation, 0);
    assert.equal(item.attempt_count, 0);
    await reject(insert, [contact.id, null, "CONTACT_ADMIN_NOTIFICATION", "en"], "23505");
    await reject(insert, [null, null, "CONTACT_ADMIN_NOTIFICATION", "en"]);
    await reject(insert, [contact.id, application.id, "CONTACT_ACKNOWLEDGMENT", "en"]);
    await reject(insert, [contact.id, null, "APPLICATION_ACKNOWLEDGMENT", "en"]);
    await reject(insert, [contact.id, null, "CONTACT_ACKNOWLEDGMENT", "de"]);
    await reject(insert, [randomUUID(), null, "CONTACT_ACKNOWLEDGMENT", "en"], "23503");
    await row(insert, [null, application.id, "APPLICATION_ADMIN_NOTIFICATION", "tr"]);
    check("owner/kind integrity, uniqueness, locale and defaults");
    await reject("UPDATE email_outbox SET status='PROCESSING' WHERE id=$1", [item.id]);
    await reject("UPDATE email_outbox SET status='SENT' WHERE id=$1", [item.id]);
    await reject("UPDATE email_outbox SET attempt_count=6,generation=6 WHERE id=$1", [item.id]);
    await reject("UPDATE email_outbox SET last_error_code='private@example.invalid' WHERE id=$1", [
      item.id,
    ]);
    await client.query(
      "UPDATE email_outbox SET status='PROCESSING',attempt_count=1,generation=1,lease_until=now()+interval '5 minutes' WHERE id=$1",
      [item.id],
    );
    await client.query(
      "UPDATE email_outbox SET status='SENT',lease_until=null,sent_at=now() WHERE id=$1",
      [item.id],
    );
    check("lease, attempt, safe error and sent constraints");
    await client.query("DELETE FROM contact_submissions WHERE id=$1", [contact.id]);
    await client.query("DELETE FROM job_applications WHERE id=$1", [application.id]);
    assert.equal((await row("SELECT count(*)::int AS n FROM email_outbox")).n, 0);
    check("retention cascade on both owners");
  } finally {
    try {
      if (created) await client.query(`DROP SCHEMA "${schema}" CASCADE`);
    } finally {
      await client.end();
    }
  }
  console.log("[EMAIL_OUTBOX_MODELS] 4/4 checks passed");
}
void main().catch((error) => {
  console.error("[EMAIL_OUTBOX_MODELS] FAIL", {
    completedChecks: passed,
    errorName: error instanceof Error ? error.name : "UnknownError",
    code: error?.code,
  });
  process.exitCode = 1;
});
