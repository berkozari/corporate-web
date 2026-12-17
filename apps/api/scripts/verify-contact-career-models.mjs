import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { join } from "node:path";
import { Client } from "pg";
import { env } from "../src/config/env.js";

const target = "20261216090000_contact_career_foundation";
const migrations = fileURLToPath(new URL("../prisma/migrations/", import.meta.url));
const url = new URL(env.DATABASE_URL);
assert.ok(
  env.NODE_ENV !== "production" &&
    ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname) &&
    url.port === "5435" &&
    ["/corporate_web", "/corporate_web_test"].includes(url.pathname),
  "Local database only",
);
const schema = `contact_career_${randomUUID().replaceAll("-", "")}`;
const client = new Client({ connectionString: env.DATABASE_URL });
let passed = 0;
let created = false;
const check = (label) => console.log(`[CONTACT_CAREER_MODELS] PASS ${++passed}: ${label}`);
const reject = (sql, params = [], code = "23514") =>
  assert.rejects(() => client.query(sql, params), { code });
const row = async (sql, params = []) => (await client.query(sql, params)).rows[0];

async function main() {
  await client.connect();
  try {
    await client.query(`CREATE SCHEMA "${schema}"`);
    created = true;
    await client.query(`SET search_path TO "${schema}", pg_catalog`);
    const names = (await readdir(migrations)).filter((name) => /^\d{14}_/.test(name)).sort();
    assert.ok(names.includes(target));
    const replay = names.filter((name) => name <= target);
    assert.equal(replay.length, 23);
    for (const name of replay)
      await client.query(await readFile(join(migrations, name, "migration.sql"), "utf8"));
    const tables = [
      "contact_submissions",
      "contact_submission_notes",
      "contact_submission_events",
      "job_openings",
      "job_opening_translations",
      "job_applications",
      "job_application_documents",
      "job_application_notes",
      "job_application_events",
    ];
    assert.equal(
      (
        await row(
          "SELECT count(*)::int AS count FROM information_schema.tables WHERE table_schema = $1 AND table_name = ANY($2::text[])",
          [schema, tables],
        )
      ).count,
      9,
    );
    check("23 migrations replayed; nine private-domain tables exist");

    const user = await row(
      "INSERT INTO users (email, password_hash, display_name, updated_at) VALUES ('fixture@example.invalid', 'fixture-only', 'Fixture', now()) RETURNING id",
    );
    const contact = await row(
      "INSERT INTO contact_submissions (full_name, email, locale, privacy_notice_version, subject, message, updated_at) VALUES ('Fixture', 'fixture@example.invalid', 'tr', 'notice-v1', 'Question', 'Message', now()) RETURNING *",
    );
    assert.equal(contact.status, "NEW");
    assert.equal(contact.version, 0);
    assert.ok(contact.privacy_acknowledged_at instanceof Date);
    assert.equal(contact.phone, null);
    await reject("UPDATE contact_submissions SET locale = 'de' WHERE id = $1", [contact.id]);
    await reject("UPDATE contact_submissions SET message = ' ' WHERE id = $1", [contact.id]);
    await reject("UPDATE contact_submissions SET privacy_notice_version = ' ' WHERE id = $1", [
      contact.id,
    ]);
    await reject("UPDATE contact_submissions SET version = -1 WHERE id = $1", [contact.id]);
    check("Contact defaults, locale, privacy notice and version constraints");

    const note = await row(
      "INSERT INTO contact_submission_notes (submission_id, author_id, body) VALUES ($1, $2, 'Internal note') RETURNING id",
      [contact.id, user.id],
    );
    await reject(
      "INSERT INTO contact_submission_notes (submission_id, body) VALUES ($1, 'Orphan')",
      [randomUUID()],
      "23503",
    );
    await reject("UPDATE contact_submission_notes SET body = ' ' WHERE id = $1", [note.id]);
    const ce =
      "INSERT INTO contact_submission_events (submission_id, actor_id, from_status, to_status, version) VALUES ($1, $2, $3, $4, $5)";
    await client.query("BEGIN");
    await client.query(
      "UPDATE contact_submissions SET status = 'IN_PROGRESS', version = 1, updated_at = now() WHERE id = $1",
      [contact.id],
    );
    await client.query(ce, [contact.id, user.id, "NEW", "IN_PROGRESS", 1]);
    await client.query("COMMIT");
    await reject(ce, [contact.id, user.id, "NEW", "IN_PROGRESS", 1], "23505");
    await reject(ce, [contact.id, user.id, "NEW", "NEW", 2]);
    await reject(ce, [contact.id, user.id, "NEW", "RESOLVED", 0]);
    check("Contact notes, event uniqueness and atomic transition fixture");

    const jobInsert =
      "INSERT INTO job_openings (title, slug, department, location, employment_type, workplace_type, updated_at) VALUES ('Engineer', $1, 'Engineering', 'Istanbul', 'FULL_TIME', 'HYBRID', now()) RETURNING *";
    const job = await row(jobInsert, ["engineer"]);
    const secondJob = await row(jobInsert, ["second-job"]);
    assert.equal(job.status, "DRAFT");
    assert.equal(job.published_at, null);
    assert.equal(job.version, 0);
    await reject(jobInsert, ["engineer"], "23505");
    await reject(jobInsert, ["bad/slug"]);
    await reject("UPDATE job_openings SET status = 'PUBLISHED' WHERE id = $1", [job.id]);
    await reject("UPDATE job_openings SET published_at = now() WHERE id = $1", [job.id]);
    await client.query(
      "UPDATE job_openings SET status = 'PUBLISHED', published_at = now(), updated_at = now() WHERE id = $1",
      [job.id],
    );
    check("Job draft defaults, slug uniqueness and publication timestamp consistency");

    const translation =
      "INSERT INTO job_opening_translations (job_id, locale, title, slug, department, location, updated_at) VALUES ($1, $2, 'Mühendis', $3, 'Mühendislik', 'İstanbul', now())";
    await client.query(translation, [job.id, "tr", "engineer"]);
    await reject(translation, [job.id, "tr", "other"], "23505");
    await reject(translation, [secondJob.id, "tr", "engineer"], "23505");
    await reject(translation, [secondJob.id, "en", "other"]);
    await reject(translation, [randomUUID(), "tr", "orphan"], "23503");
    check("TR translation ownership and independent locale slug uniqueness");

    const appInsert =
      "INSERT INTO job_applications (job_id, full_name, email, locale, privacy_notice_version, updated_at) VALUES ($1, 'Applicant fixture', 'fixture@example.invalid', 'en', 'notice-v1', now()) RETURNING *";
    const app = await row(appInsert, [job.id]);
    assert.equal(app.status, "NEW");
    assert.equal(app.cover_letter, "");
    assert.equal(app.version, 0);
    await reject(appInsert, [randomUUID()], "23503");
    await reject("DELETE FROM job_openings WHERE id = $1", [job.id], "23503");
    await reject("UPDATE job_applications SET locale = 'de' WHERE id = $1", [app.id]);
    check("Application defaults, required job relation and job deletion protection");

    const docId = randomUUID();
    const key = `career/cv/${docId}.pdf`;
    const insertDoc =
      "INSERT INTO job_application_documents (id, application_id, storage_key, size_bytes, checksum_sha256, updated_at) VALUES ($1, $2, $3, $4, $5, now()) RETURNING *";
    const doc = await row(insertDoc, [docId, app.id, key, 1024, "a".repeat(64)]);
    assert.equal(doc.status, "QUARANTINED");
    assert.equal(doc.scanned_at, null);
    assert.equal(doc.mime_type, "application/pdf");
    const otherDoc = randomUUID();
    await reject(
      insertDoc,
      [otherDoc, app.id, `career/cv/${otherDoc}.pdf`, 1024, "b".repeat(64)],
      "23505",
    );
    await reject(
      "UPDATE job_application_documents SET storage_key = 'media/originals/unsafe' WHERE id = $1",
      [docId],
    );
    await reject("UPDATE job_application_documents SET mime_type = 'image/png' WHERE id = $1", [
      docId,
    ]);
    await reject("UPDATE job_application_documents SET size_bytes = 5242881 WHERE id = $1", [
      docId,
    ]);
    await reject("UPDATE job_application_documents SET checksum_sha256 = 'invalid' WHERE id = $1", [
      docId,
    ]);
    await reject("UPDATE job_application_documents SET status = 'CLEAN' WHERE id = $1", [docId]);
    await client.query(
      "UPDATE job_application_documents SET status = 'CLEAN', scanned_at = now(), updated_at = now() WHERE id = $1",
      [docId],
    );
    await reject("DELETE FROM job_applications WHERE id = $1", [app.id], "23503");
    check("CV metadata, one-document constraint, quarantine and deletion boundary");

    await client.query(
      "INSERT INTO job_application_notes (application_id, author_id, body) VALUES ($1, $2, 'Review')",
      [app.id, user.id],
    );
    const ae =
      "INSERT INTO job_application_events (application_id, actor_id, from_status, to_status, version) VALUES ($1, $2, $3, $4, $5)";
    await client.query("BEGIN");
    await client.query(
      "UPDATE job_applications SET status = 'UNDER_REVIEW', version = 1, updated_at = now() WHERE id = $1",
      [app.id],
    );
    await client.query(ae, [app.id, user.id, "NEW", "UNDER_REVIEW", 1]);
    await client.query("COMMIT");
    await reject(ae, [app.id, user.id, "NEW", "UNDER_REVIEW", 1], "23505");
    await reject(ae, [app.id, user.id, "NEW", "NEW", 2]);
    await client.query("DELETE FROM users WHERE id = $1", [user.id]);
    for (const [table, field] of [
      ["contact_submission_notes", "author_id"],
      ["contact_submission_events", "actor_id"],
      ["job_application_notes", "author_id"],
      ["job_application_events", "actor_id"],
    ]) {
      assert.equal(
        (await row(`SELECT count(*)::int AS count FROM ${table} WHERE ${field} IS NULL`)).count,
        1,
      );
    }
    check("Application notes/events and staff deletion SET NULL");

    // Metadata only fixture; no physical object exists in this isolated schema.
    await client.query("DELETE FROM job_application_documents WHERE id = $1", [docId]);
    await client.query("DELETE FROM job_applications WHERE id = $1", [app.id]);
    await client.query("DELETE FROM job_openings WHERE id = $1", [job.id]);
    await client.query("DELETE FROM contact_submissions WHERE id = $1", [contact.id]);
    for (const table of [
      "contact_submission_notes",
      "contact_submission_events",
      "job_application_notes",
      "job_application_events",
      "job_opening_translations",
    ])
      assert.equal((await row(`SELECT count(*)::int AS count FROM ${table}`)).count, 0);
    check("Explicit CV cleanup followed by application, translation and event cascade");
    assert.equal(passed, 9);
    console.log(`[CONTACT_CAREER_MODELS] ${passed}/9 checks passed`);
  } finally {
    try {
      await client.query("ROLLBACK");
      if (created) await client.query(`DROP SCHEMA "${schema}" CASCADE`);
    } finally {
      await client.end();
    }
  }
}
main().catch((error) => {
  console.error("[CONTACT_CAREER_MODELS] FAIL", {
    completedChecks: passed,
    code: error.code,
    name: error.name,
    constraint: error.constraint,
  });
  process.exitCode = 1;
});
