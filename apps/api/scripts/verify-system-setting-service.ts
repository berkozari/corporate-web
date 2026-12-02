import { randomUUID } from "node:crypto";

import {
  SystemSettingConflictError,
  SystemSettingNotFoundError,
} from "../src/errors/system-setting.errors.js";

import { connectDatabase, disconnectDatabase, prisma } from "../src/lib/prisma.js";

import { withTransaction } from "../src/lib/transaction.js";

import { PrismaSystemSettingRepository } from "../src/repositories/system-setting.repository.js";

import { SystemSettingService } from "../src/services/system-setting.service.js";

class RollbackVerification extends Error {}

const key = `verification.test${randomUUID().replaceAll("-", "")}`;

let passed = 0;

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) {
    throw new Error(message);
  }
}

function pass(message: string): void {
  passed++;

  console.log(`[SERVICE_SMOKE] PASS: ${message}`);
}

try {
  await connectDatabase();

  const repository = new PrismaSystemSettingRepository(prisma);

  const service = new SystemSettingService(repository);

  const initial = await service.getByKey("site.name");

  assert(initial.key === "site.name", "Seed lookup failed");

  pass("Service reads existing seed data");

  assert(
    typeof initial.createdAt === "string" && !Number.isNaN(Date.parse(initial.createdAt)),
    "Invalid DTO timestamp",
  );

  pass("DTO timestamp serialization");

  const settings = await service.list({
    group: "GENERAL",
    limit: 10,
  });

  assert(
    settings.every((setting) => setting.group === "GENERAL"),
    "Group filtering failed",
  );

  assert(settings.length <= 10, "List limit failed");

  pass("Repository filtering and limit");

  try {
    await withTransaction(async (client) => {
      const txRepository = new PrismaSystemSettingRepository(client);

      const txService = new SystemSettingService(txRepository);

      const created = await txService.create({
        key,
        value: true,
      });

      assert(
        created.key === key && created.value === true && created.isPublic === false,
        "Service create failed",
      );

      pass("Service creates private setting");

      const found = await txService.getByKey(key);

      assert(found.id === created.id, "Service lookup failed");

      pass("Service reads created setting");

      const updated = await txService.update(key, {
        value: false,
        group: "SYSTEM",
      });

      assert(updated.value === false && updated.group === "SYSTEM", "Service update failed");

      pass("Service updates setting");

      await txService.delete(key);

      assert((await txRepository.findByKey(key)) === null, "Service delete failed");

      pass("Service deletes setting");

      await txService.create({
        key,
        value: "rollback",
      });

      throw new RollbackVerification();
    });

    throw new Error("Expected rollback did not occur");
  } catch (error) {
    if (!(error instanceof RollbackVerification)) {
      throw error;
    }
  }

  assert((await repository.findByKey(key)) === null, "Rollback left a test record");

  pass("Transaction rollback");

  try {
    await service.getByKey(key);

    throw new Error("Expected not-found error");
  } catch (error) {
    assert(error instanceof SystemSettingNotFoundError, "Incorrect domain error");

    pass("Not-found domain error");
  }

  try {
    await withTransaction(async (client) => {
      const txService = new SystemSettingService(new PrismaSystemSettingRepository(client));

      await txService.create({
        key,
        value: true,
      });

      await txService.create({
        key,
        value: false,
      });

      throw new RollbackVerification();
    });

    throw new Error("Expected conflict error");
  } catch (error) {
    assert(error instanceof SystemSettingConflictError, "Incorrect conflict domain error");

    pass("Unique constraint domain error mapping");
  }

  assert((await repository.findByKey(key)) === null, "Conflict transaction left test data");

  pass("Conflict rollback cleanup");

  try {
    await service.update(key, { value: true });

    throw new Error("Expected update not-found error");
  } catch (error) {
    assert(error instanceof SystemSettingNotFoundError, "Incorrect update error");

    pass("Update not-found error mapping");
  }

  try {
    await service.delete(key);

    throw new Error("Expected delete not-found error");
  } catch (error) {
    assert(error instanceof SystemSettingNotFoundError, "Incorrect delete error");

    pass("Delete not-found error mapping");
  }
} catch (error) {
  console.error("[SERVICE_SMOKE] FAIL:", {
    name: error instanceof Error ? error.name : "UnknownError",
    code: error instanceof Error && "code" in error ? error.code : "UNKNOWN",
  });

  process.exitCode = 1;
} finally {
  try {
    await disconnectDatabase();

    pass("Database graceful disconnection");
  } catch {
    console.error("[SERVICE_SMOKE] FAIL: Database disconnection");

    process.exitCode = 1;
  }
}

console.log(`[SERVICE_SMOKE] ${passed}/14 checks passed`);

if (passed !== 14) {
  process.exitCode = 1;
}
