import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { join } from "node:path";
import { Client } from "pg";
import { env } from "../src/config/env.js";

const target = "20261215150000_corporate_content_foundation";
const migrations = fileURLToPath(new URL("../prisma/migrations/", import.meta.url));
const url = new URL(env.DATABASE_URL);
assert.ok(
  env.NODE_ENV !== "production" &&
    ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname) &&
    url.port === "5435" &&
    ["/corporate_web", "/corporate_web_test"].includes(url.pathname),
  "Local database only",
);
const schema = `corporate_content_${randomUUID().replaceAll("-", "")}`;
const client = new Client({ connectionString: env.DATABASE_URL });
let passed = 0;
let created = false;
const ids = {};
const check = (label) => console.log(`[CORPORATE_MODELS] PASS ${++passed}: ${label}`);
const reject = (sql, params, code = "23514") =>
  assert.rejects(() => client.query(sql, params), { code });
async function main() {
  await client.connect();
  try {
    await client.query(`CREATE SCHEMA "${schema}"`);
    created = true;
    await client.query(`SET search_path TO "${schema}", pg_catalog`);
    const names = (await readdir(migrations)).filter((name) => /^\d{14}_/.test(name)).sort();
    assert.ok(names.includes(target));
    for (const name of names.filter((name) => name <= target)) {
      await client.query(await readFile(join(migrations, name, "migration.sql"), "utf8"));
    }
    check("All migrations through corporate foundation replayed in isolated schema");
    {
      const result = await client.query(
        "INSERT INTO services (title, slug, updated_at) VALUES ($1, $2, now()) RETURNING *",
        ["Fixture", "fixture-slug"],
      );
      const row = result.rows[0];
      ids.Service = row.id;
      assert.equal(row.position, 0);
      assert.equal(row.is_visible, false);
      assert.equal(row.is_featured, false);
      await reject("UPDATE services SET position = -1 WHERE id = $1", [row.id]);
      await reject("UPDATE services SET title = ' ' WHERE id = $1", [row.id]);
      await reject("UPDATE services SET slug = 'invalid/slug' WHERE id = $1", [row.id]);
      await client.query(
        "INSERT INTO service_translations (service_id, locale, title, slug, updated_at) VALUES ($1, $2, $3, $4, now())",
        [row.id, "tr", "Türkçe içerik", "turkce-icerik"],
      );
      await reject(
        "INSERT INTO service_translations (service_id, locale, title, slug, updated_at) VALUES ($1, $2, $3, $4, now())",
        [row.id, "tr", "Türkçe içerik", "turkce-icerik"],
        "23505",
      );
      await reject(
        "INSERT INTO service_translations (service_id, locale, title, slug, updated_at) VALUES ($1, $2, $3, $4, now())",
        [row.id, "en", "Türkçe içerik", "turkce-icerik"],
      );
      await reject(
        "INSERT INTO service_translations (service_id, locale, title, slug, updated_at) VALUES ($1, $2, $3, $4, now())",
        [randomUUID(), "tr", "Türkçe içerik", "orphan-slug"],
        "23503",
      );
      check("Service: defaults, constraints, translation uniqueness, locale and FK");
    }
    {
      const result = await client.query(
        "INSERT INTO clients (name, updated_at) VALUES ($1, now()) RETURNING *",
        ["Fixture"],
      );
      const row = result.rows[0];
      ids.Client = row.id;
      assert.equal(row.position, 0);
      assert.equal(row.is_visible, false);
      assert.equal(row.is_featured, false);
      await reject("UPDATE clients SET position = -1 WHERE id = $1", [row.id]);
      await reject("UPDATE clients SET name = ' ' WHERE id = $1", [row.id]);
      await client.query(
        "INSERT INTO client_translations (client_id, locale, name, updated_at) VALUES ($1, $2, $3, now())",
        [row.id, "tr", "Türkçe içerik"],
      );
      await reject(
        "INSERT INTO client_translations (client_id, locale, name, updated_at) VALUES ($1, $2, $3, now())",
        [row.id, "tr", "Türkçe içerik"],
        "23505",
      );
      await reject(
        "INSERT INTO client_translations (client_id, locale, name, updated_at) VALUES ($1, $2, $3, now())",
        [row.id, "en", "Türkçe içerik"],
      );
      await reject(
        "INSERT INTO client_translations (client_id, locale, name, updated_at) VALUES ($1, $2, $3, now())",
        [randomUUID(), "tr", "Türkçe içerik"],
        "23503",
      );
      check("Client: defaults, constraints, translation uniqueness, locale and FK");
    }
    {
      const result = await client.query(
        "INSERT INTO projects (title, slug, client_id, updated_at) VALUES ($1, $2, $3, now()) RETURNING *",
        ["Fixture", "fixture-slug", ids.Client],
      );
      const row = result.rows[0];
      ids.Project = row.id;
      assert.equal(row.position, 0);
      assert.equal(row.is_visible, false);
      assert.equal(row.is_featured, false);
      await reject("UPDATE projects SET position = -1 WHERE id = $1", [row.id]);
      await reject("UPDATE projects SET title = ' ' WHERE id = $1", [row.id]);
      await reject("UPDATE projects SET slug = 'invalid/slug' WHERE id = $1", [row.id]);
      await client.query(
        "INSERT INTO project_translations (project_id, locale, title, slug, updated_at) VALUES ($1, $2, $3, $4, now())",
        [row.id, "tr", "Türkçe içerik", "turkce-icerik"],
      );
      await reject(
        "INSERT INTO project_translations (project_id, locale, title, slug, updated_at) VALUES ($1, $2, $3, $4, now())",
        [row.id, "tr", "Türkçe içerik", "turkce-icerik"],
        "23505",
      );
      await reject(
        "INSERT INTO project_translations (project_id, locale, title, slug, updated_at) VALUES ($1, $2, $3, $4, now())",
        [row.id, "en", "Türkçe içerik", "turkce-icerik"],
      );
      await reject(
        "INSERT INTO project_translations (project_id, locale, title, slug, updated_at) VALUES ($1, $2, $3, $4, now())",
        [randomUUID(), "tr", "Türkçe içerik", "orphan-slug"],
        "23503",
      );
      check("Project: defaults, constraints, translation uniqueness, locale and FK");
    }
    {
      const result = await client.query(
        "INSERT INTO case_studies (title, slug, project_id, updated_at) VALUES ($1, $2, $3, now()) RETURNING *",
        ["Fixture", "fixture-slug", ids.Project],
      );
      const row = result.rows[0];
      ids.CaseStudy = row.id;
      assert.equal(row.position, 0);
      assert.equal(row.is_visible, false);
      assert.equal(row.is_featured, false);
      await reject("UPDATE case_studies SET position = -1 WHERE id = $1", [row.id]);
      await reject("UPDATE case_studies SET title = ' ' WHERE id = $1", [row.id]);
      await reject("UPDATE case_studies SET slug = 'invalid/slug' WHERE id = $1", [row.id]);
      await client.query(
        "INSERT INTO case_study_translations (case_study_id, locale, title, slug, updated_at) VALUES ($1, $2, $3, $4, now())",
        [row.id, "tr", "Türkçe içerik", "turkce-icerik"],
      );
      await reject(
        "INSERT INTO case_study_translations (case_study_id, locale, title, slug, updated_at) VALUES ($1, $2, $3, $4, now())",
        [row.id, "tr", "Türkçe içerik", "turkce-icerik"],
        "23505",
      );
      await reject(
        "INSERT INTO case_study_translations (case_study_id, locale, title, slug, updated_at) VALUES ($1, $2, $3, $4, now())",
        [row.id, "en", "Türkçe içerik", "turkce-icerik"],
      );
      await reject(
        "INSERT INTO case_study_translations (case_study_id, locale, title, slug, updated_at) VALUES ($1, $2, $3, $4, now())",
        [randomUUID(), "tr", "Türkçe içerik", "orphan-slug"],
        "23503",
      );
      check("CaseStudy: defaults, constraints, translation uniqueness, locale and FK");
    }
    {
      const result = await client.query(
        "INSERT INTO team_members (role, name, updated_at) VALUES ($1, $2, now()) RETURNING *",
        ["Fixture", "Fixture"],
      );
      const row = result.rows[0];
      ids.TeamMember = row.id;
      assert.equal(row.position, 0);
      assert.equal(row.is_visible, false);
      assert.equal(row.is_featured, false);
      await reject("UPDATE team_members SET position = -1 WHERE id = $1", [row.id]);
      await reject("UPDATE team_members SET role = ' ' WHERE id = $1", [row.id]);
      await client.query(
        "INSERT INTO team_member_translations (team_member_id, locale, role, updated_at) VALUES ($1, $2, $3, now())",
        [row.id, "tr", "Türkçe içerik"],
      );
      await reject(
        "INSERT INTO team_member_translations (team_member_id, locale, role, updated_at) VALUES ($1, $2, $3, now())",
        [row.id, "tr", "Türkçe içerik"],
        "23505",
      );
      await reject(
        "INSERT INTO team_member_translations (team_member_id, locale, role, updated_at) VALUES ($1, $2, $3, now())",
        [row.id, "en", "Türkçe içerik"],
      );
      await reject(
        "INSERT INTO team_member_translations (team_member_id, locale, role, updated_at) VALUES ($1, $2, $3, now())",
        [randomUUID(), "tr", "Türkçe içerik"],
        "23503",
      );
      check("TeamMember: defaults, constraints, translation uniqueness, locale and FK");
    }
    {
      const result = await client.query(
        "INSERT INTO faqs (question, answer, updated_at) VALUES ($1, $2, now()) RETURNING *",
        ["Fixture", "Fixture"],
      );
      const row = result.rows[0];
      ids.Faq = row.id;
      assert.equal(row.position, 0);
      assert.equal(row.is_visible, false);
      assert.equal(row.is_featured, false);
      await reject("UPDATE faqs SET position = -1 WHERE id = $1", [row.id]);
      await reject("UPDATE faqs SET question = ' ' WHERE id = $1", [row.id]);
      await client.query(
        "INSERT INTO faq_translations (faq_id, locale, question, answer, updated_at) VALUES ($1, $2, $3, $4, now())",
        [row.id, "tr", "Türkçe içerik", "Türkçe içerik"],
      );
      await reject(
        "INSERT INTO faq_translations (faq_id, locale, question, answer, updated_at) VALUES ($1, $2, $3, $4, now())",
        [row.id, "tr", "Türkçe içerik", "Türkçe içerik"],
        "23505",
      );
      await reject(
        "INSERT INTO faq_translations (faq_id, locale, question, answer, updated_at) VALUES ($1, $2, $3, $4, now())",
        [row.id, "en", "Türkçe içerik", "Türkçe içerik"],
      );
      await reject(
        "INSERT INTO faq_translations (faq_id, locale, question, answer, updated_at) VALUES ($1, $2, $3, $4, now())",
        [randomUUID(), "tr", "Türkçe içerik", "Türkçe içerik"],
        "23503",
      );
      check("Faq: defaults, constraints, translation uniqueness, locale and FK");
    }
    {
      const result = await client.query(
        "INSERT INTO testimonials (quote, author_name, client_id, updated_at) VALUES ($1, $2, $3, now()) RETURNING *",
        ["Fixture", "Fixture", ids.Client],
      );
      const row = result.rows[0];
      ids.Testimonial = row.id;
      assert.equal(row.position, 0);
      assert.equal(row.is_visible, false);
      assert.equal(row.is_featured, false);
      await reject("UPDATE testimonials SET position = -1 WHERE id = $1", [row.id]);
      await reject("UPDATE testimonials SET quote = ' ' WHERE id = $1", [row.id]);
      await client.query(
        "INSERT INTO testimonial_translations (testimonial_id, locale, quote, updated_at) VALUES ($1, $2, $3, now())",
        [row.id, "tr", "Türkçe içerik"],
      );
      await reject(
        "INSERT INTO testimonial_translations (testimonial_id, locale, quote, updated_at) VALUES ($1, $2, $3, now())",
        [row.id, "tr", "Türkçe içerik"],
        "23505",
      );
      await reject(
        "INSERT INTO testimonial_translations (testimonial_id, locale, quote, updated_at) VALUES ($1, $2, $3, now())",
        [row.id, "en", "Türkçe içerik"],
      );
      await reject(
        "INSERT INTO testimonial_translations (testimonial_id, locale, quote, updated_at) VALUES ($1, $2, $3, now())",
        [randomUUID(), "tr", "Türkçe içerik"],
        "23503",
      );
      check("Testimonial: defaults, constraints, translation uniqueness, locale and FK");
    }
    await reject("DELETE FROM projects WHERE id = $1", [ids.Project], "23503");
    await reject("DELETE FROM clients WHERE id = $1", [ids.Client], "23503");
    await reject(
      "INSERT INTO case_studies(project_id,title,slug,updated_at) VALUES ($1,'Other','other',now())",
      [ids.Project],
      "23505",
    );
    check("Client/project references restricted and one case study per project");
    await reject(
      "INSERT INTO services(title,slug,updated_at) VALUES ('Duplicate','fixture-slug',now())",
      [],
      "23505",
    );
    const second = await client.query(
      "INSERT INTO services(title,slug,updated_at) VALUES ('Second','second',now()) RETURNING id",
    );
    await reject(
      "INSERT INTO service_translations(service_id,locale,title,slug,updated_at) VALUES ($1,'tr','Duplicate','turkce-icerik',now())",
      [second.rows[0].id],
      "23505",
    );
    check("English and Turkish slugs are unique independently within the module");
    await client.query("DELETE FROM services WHERE id = $1", [ids.Service]);
    const remaining = await client.query(
      "SELECT count(*)::int AS count FROM service_translations WHERE service_id = $1",
      [ids.Service],
    );
    assert.equal(remaining.rows[0].count, 0);
    check("Owner deletion cascades only to its translations");
    console.log(`[CORPORATE_MODELS] ${passed}/11 checks passed`);
  } finally {
    try {
      // A failed migration may leave the explicit transaction aborted.
      await client.query("ROLLBACK");
      if (created) await client.query(`DROP SCHEMA "${schema}" CASCADE`);
    } finally {
      await client.end();
    }
  }
}
main().catch((error) => {
  console.error("[CORPORATE_MODELS] FAIL", {
    completedChecks: passed,
    code: error.code,
    name: error.name,
    constraint: error.constraint,
  });
  process.exitCode = 1;
});
