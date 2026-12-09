import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { spawnSync } from "node:child_process";
import { Client } from "pg";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../src/generated/prisma/client.js";
import { env } from "../src/config/env.js";
import { PrismaPageRepository } from "../src/modules/pages/prisma-page.repository.js";
import { PageService } from "../src/modules/pages/page.service.js";

let passed = 0;
function check(label: string): void {
  passed++;
  console.log(`[PAGE_REPOSITORY] PASS: ${label}`);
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
  const name = `corp_page_repo_${randomBytes(12).toString("hex")}`;
  assert.match(name, /^corp_page_repo_[a-f0-9]{24}$/);
  const maintenance = new URL(base);
  maintenance.pathname = "/postgres";
  const isolated = new URL(base);
  isolated.pathname = `/${name}`;
  const admin = new Client({
    connectionString: maintenance.toString(),
    connectionTimeoutMillis: 5000,
  });
  let created = false;
  try {
    await admin.connect();
    await admin.query(`CREATE DATABASE "${name}"`);
    created = true;
    const deploy = spawnSync(
      "pnpm",
      ["exec", "prisma", "migrate", "deploy", "--config", "prisma7.config.ts"],
      {
        env: { ...process.env, DATABASE_URL: isolated.toString() },
        encoding: "utf8",
        timeout: 120000,
      },
    );
    assert.ok(!deploy.error && deploy.status === 0, "Isolated migration deployment failed");
    check("Full migration chain applied");
    const db = new PrismaClient({
      adapter: new PrismaPg({ connectionString: isolated.toString() }),
    });
    try {
      const user = await db.user.create({
        data: {
          email: `${randomUUID()}@example.invalid`,
          passwordHash: "non-login-fixture",
          displayName: "Repository test",
        },
      });
      const editor = await db.user.create({
        data: {
          email: `${randomUUID()}@example.invalid`,
          passwordHash: "non-login-fixture",
          displayName: "Repository editor",
        },
      });
      const service = new PageService(new PrismaPageRepository(db));
      const about = await service.create(
        { title: "About us", slug: "about-us", body: "Plain text" },
        user.id,
      );
      const other = await service.create({ title: "100% Services", slug: "services" }, user.id);
      assert.equal(about.status, "DRAFT");
      assert.equal(about.createdById, user.id);
      assert.equal(about.updatedById, user.id);
      assert.equal((await service.getById(about.id)).body, "Plain text");
      assert.equal((await service.getBySlug(about.slug)).id, about.id);
      check("Draft creation and detail lookup");
      const race = await Promise.allSettled([
        service.create({ title: "Race", slug: "race" }, user.id),
        service.create({ title: "Race", slug: "race" }, user.id),
      ]);
      assert.equal(race.filter((result) => result.status === "fulfilled").length, 1);
      const rejected = race.find((result) => result.status === "rejected");
      assert.ok(rejected?.status === "rejected");
      assert.equal((rejected.reason as { code?: string }).code, "PAGE_SLUG_CONFLICT");
      check("Concurrent duplicate slug maps to conflict");
      const list = await service.list({ search: "SERVICES", status: "DRAFT" });
      assert.equal(list.items.length, 1);
      assert.equal(list.items[0]?.id, other.id);
      assert.ok(!Object.hasOwn(list.items[0] ?? {}, "body"));
      const literal = await service.list({ search: "%" });
      assert.equal(literal.items.length, 1);
      assert.equal(literal.items[0]?.id, other.id);
      const first = await service.list({ page: 1, limit: 1, sortBy: "slug", sortOrder: "asc" });
      const second = await service.list({ page: 2, limit: 1, sortBy: "slug", sortOrder: "asc" });
      assert.equal(first.items[0]?.id, about.id);
      assert.notEqual(first.items[0]?.id, second.items[0]?.id);
      check("Literal search, filtering and stable pagination without body");
      const updated = await service.update(about.id, { title: "About updated" }, editor.id);
      assert.equal(updated.title, "About updated");
      assert.equal(updated.body, "Plain text");
      assert.equal(updated.createdById, user.id);
      assert.equal(updated.updatedById, editor.id);
      await assert.rejects(service.update(about.id, { slug: other.slug }, editor.id), {
        code: "PAGE_SLUG_CONFLICT",
      });
      check("Partial update preserves author and maps slug conflict");
      await db.page.update({
        where: { id: about.id },
        data: { status: "PUBLISHED", publishedAt: new Date() },
      });
      await assert.rejects(service.update(about.id, { title: "Blocked" }, editor.id), {
        code: "PAGE_STATE_CONFLICT",
      });
      await assert.rejects(service.delete(about.id), { code: "PAGE_STATE_CONFLICT" });
      assert.equal((await service.getById(about.id)).title, "About updated");
      check("Published records reject draft writes");
      await service.delete(other.id);
      await assert.rejects(service.getById(other.id), { statusCode: 404 });
      await assert.rejects(service.delete(other.id), { statusCode: 404 });
      await assert.rejects(service.update(other.id, { title: "Missing" }, editor.id), {
        statusCode: 404,
      });
      check("Draft deletion and missing record handling");
    } finally {
      await db.$disconnect();
    }
  } finally {
    try {
      if (created) {
        await admin.query(`DROP DATABASE "${name}" WITH (FORCE)`);
        const remaining = await admin.query("SELECT 1 FROM pg_database WHERE datname=$1", [name]);
        assert.equal(remaining.rowCount, 0);
        check("Isolated database removed");
      }
    } finally {
      await admin.end();
    }
  }
  assert.equal(passed, 8);
  console.log(`[PAGE_REPOSITORY] ${passed}/8 checks passed`);
}
main().catch((error: unknown) => {
  console.error("[PAGE_REPOSITORY] FAIL", {
    errorName: error instanceof Error ? error.name : "UnknownError",
    completedChecks: passed,
  });
  process.exitCode = 1;
});
