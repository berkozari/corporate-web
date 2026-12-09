import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { spawnSync } from "node:child_process";
import { Client } from "pg";
import { env } from "../src/config/env.js";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../src/generated/prisma/client.js";
import { createDefaultPageBlock } from "@corporate-web/contracts";
import { BlockService } from "../src/modules/page-builder/block.service.js";
import { PrismaBlockRepository } from "../src/modules/page-builder/prisma-block.repository.js";

let passed = 0;
function check(label: string): void {
  passed++;
  console.log(`[PAGE_BLOCK_REPOSITORY] PASS: ${label}`);
}

async function main(): Promise<void> {
  const base = new URL(env.DATABASE_URL);
  assert.ok(
    env.NODE_ENV !== "production" &&
      ["postgresql:", "postgres:"].includes(base.protocol) &&
      ["localhost", "127.0.0.1", "[::1]"].includes(base.hostname) &&
      base.port === "5435" &&
      ["/corporate_web", "/corporate_web_test"].includes(base.pathname),
    "Local development database required",
  );
  const databaseName = `corp_block_repo_${randomBytes(12).toString("hex")}`;
  assert.match(databaseName, /^corp_block_repo_[a-f0-9]{24}$/);
  const maintenance = new URL(base);
  maintenance.pathname = "/postgres";
  const isolated = new URL(base);
  isolated.pathname = `/${databaseName}`;
  const admin = new Client({
    connectionString: maintenance.toString(),
    connectionTimeoutMillis: 5000,
  });
  let created = false;
  try {
    await admin.connect();
    await admin.query(`CREATE DATABASE "${databaseName}"`);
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
    const db = new PrismaClient({
      adapter: new PrismaPg({ connectionString: isolated.toString() }),
    });
    try {
      const actor = await db.user.create({
        data: {
          email: `${randomUUID()}@example.invalid`,
          passwordHash: "non-login-fixture",
          displayName: "Block test",
        },
      });
      const makePage = (slug: string) =>
        db.page.create({ data: { title: slug, slug, body: "Legacy body" } });
      const page = await makePage("first-page");
      const other = await makePage("second-page");
      const service = new BlockService(new PrismaBlockRepository(db));
      const spacer = createDefaultPageBlock("SPACER");
      assert.deepEqual(await service.list(page.id), []);
      await assert.rejects(service.list(randomUUID()), { statusCode: 404 });
      check("Empty and missing page lookup");
      const first = await service.create(page.id, spacer, actor.id);
      const second = await service.create(page.id, createDefaultPageBlock("HERO"), actor.id);
      const third = await service.create(page.id, spacer, actor.id);
      assert.deepEqual(
        (await service.list(page.id)).map((block) => block.position),
        [0, 1, 2],
      );
      assert.equal((await service.getById(page.id, first.id)).id, first.id);
      const parent = await db.page.findUniqueOrThrow({ where: { id: page.id } });
      assert.equal(parent.updatedById, actor.id);
      assert.equal(parent.body, "Legacy body");
      check("Append order, detail and actor attribution");
      await assert.rejects(service.getById(other.id, first.id), { statusCode: 404 });
      await assert.rejects(service.update(other.id, first.id, { isEnabled: false }, actor.id), {
        statusCode: 404,
      });
      await assert.rejects(service.delete(other.id, first.id, actor.id), { statusCode: 404 });
      check("Cross-page block isolation");
      const updated = await service.update(
        page.id,
        first.id,
        { content: { type: "SPACER", schemaVersion: 1, data: { size: "XL" } }, isEnabled: false },
        actor.id,
      );
      assert.equal(updated.isEnabled, false);
      assert.deepEqual(updated.data, { size: "XL" });
      await assert.rejects(
        service.update(page.id, first.id, { content: createDefaultPageBlock("HERO") }, actor.id),
        { code: "BLOCK_TYPE_CONFLICT" },
      );
      check("Content and visibility update, immutable block type");
      await service.delete(page.id, second.id, actor.id);
      assert.deepEqual(
        (await service.list(page.id)).map((block) => [block.id, block.position]),
        [
          [first.id, 0],
          [third.id, 1],
        ],
      );
      await db.pageBlock.update({ where: { id: third.id }, data: { position: 2147483647 } });
      const appended = await service.create(page.id, spacer, actor.id);
      assert.equal(appended.position, 2);
      check("Delete compaction and gap normalization");
      await db.page.update({
        where: { id: page.id },
        data: { status: "PUBLISHED", publishedAt: new Date() },
      });
      await assert.rejects(service.create(page.id, spacer, actor.id), {
        code: "PAGE_STATE_CONFLICT",
      });
      await assert.rejects(service.update(page.id, first.id, { isEnabled: true }, actor.id), {
        code: "PAGE_STATE_CONFLICT",
      });
      await assert.rejects(service.delete(page.id, first.id, actor.id), {
        code: "PAGE_STATE_CONFLICT",
      });
      assert.equal((await service.list(page.id)).length, 3);
      check("Published pages reject all block writes");
      await db.pageBlock.createMany({
        data: Array.from({ length: 99 }, (_, position) => ({
          pageId: other.id,
          position,
          type: spacer.type,
          schemaVersion: spacer.schemaVersion,
          data: spacer.data,
        })),
      });
      const race = await Promise.allSettled([
        service.create(other.id, spacer, actor.id),
        service.create(other.id, spacer, actor.id),
      ]);
      assert.equal(race.filter((result) => result.status === "fulfilled").length, 1);
      const rejected = race.find((result) => result.status === "rejected");
      assert.ok(rejected?.status === "rejected");
      assert.equal((rejected.reason as { code?: string }).code, "PAGE_BLOCK_LIMIT");
      assert.equal((await service.list(other.id)).length, 100);
      check("Concurrent append respects 100-block limit");
      const contested = await makePage("contested-page");
      const [write, publish] = await Promise.allSettled([
        service.create(contested.id, spacer, actor.id),
        db.page.updateMany({
          where: { id: contested.id, status: "DRAFT" },
          data: { status: "PUBLISHED", publishedAt: new Date() },
        }),
      ]);
      assert.equal(publish.status, "fulfilled");
      if (write.status === "rejected")
        assert.equal((write.reason as { code?: string }).code, "PAGE_STATE_CONFLICT");
      assert.equal((await service.list(contested.id)).length, write.status === "fulfilled" ? 1 : 0);
      assert.equal(
        (await db.page.findUniqueOrThrow({ where: { id: contested.id } })).status,
        "PUBLISHED",
      );
      check("Concurrent publish and block append preserve lifecycle");
    } finally {
      await db.$disconnect();
    }
  } finally {
    try {
      if (created) {
        await admin.query(`DROP DATABASE "${databaseName}" WITH (FORCE)`);
        const remaining = await admin.query("SELECT 1 FROM pg_database WHERE datname=$1", [
          databaseName,
        ]);
        assert.equal(remaining.rowCount, 0);
        check("Isolated database removed");
      }
    } finally {
      await admin.end();
    }
  }
  assert.equal(passed, 10);
  console.log(`[PAGE_BLOCK_REPOSITORY] ${passed}/10 checks passed`);
}

main().catch((error: unknown) => {
  console.error("[PAGE_BLOCK_REPOSITORY] FAIL", {
    completedChecks: passed,
    errorName: error instanceof Error ? error.name : "UnknownError",
    location:
      error instanceof Error
        ? error.stack?.match(/verify-page-block-repository\.ts:\d+:\d+/)?.[0]
        : undefined,
  });
  process.exitCode = 1;
});
