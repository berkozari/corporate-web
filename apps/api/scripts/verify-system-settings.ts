import { randomUUID } from "node:crypto";

import { connectDatabase, disconnectDatabase, prisma } from "../src/lib/prisma.js";

import { Prisma, SettingGroup } from "../src/generated/prisma/client.js";

import { systemSettingsSeed } from "../prisma/seeds/system-settings.seed.js";

class RollbackVerification extends Error {}

let passed = 0;

const testKey = `verification.${randomUUID()}`;

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) {
    throw new Error(message);
  }
}

function pass(message: string): void {
  passed++;
  console.log(`[SETTINGS_SMOKE] PASS: ${message}`);
}

async function expectRollback(callback: () => Promise<void>): Promise<void> {
  try {
    await callback();

    throw new Error("Expected rollback did not occur");
  } catch (error) {
    if (!(error instanceof RollbackVerification)) {
      throw error;
    }
  }
}

try {
  await connectDatabase();

  const seedKeys = systemSettingsSeed.map((setting) => setting.key);

  const existingSettings = await prisma.systemSetting.count({
    where: {
      key: {
        in: seedKeys,
      },
    },
  });

  assert(existingSettings === seedKeys.length, "Missing initial settings");

  pass("Initial seed records exist");

  await expectRollback(async () => {
    await prisma.$transaction(async (tx) => {
      const created = await tx.systemSetting.create({
        data: {
          key: testKey,
          value: {
            enabled: true,
            count: 42,
          },
        },
      });

      assert(created.key === testKey, "Create failed");

      pass("Create setting");

      assert(
        /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(created.id),
        "Invalid generated UUID",
      );

      pass("Database-generated UUID");

      assert(
        created.isPublic === false && created.group === SettingGroup.GENERAL,
        "Invalid default values",
      );

      pass("Database default values");

      assert(
        created.createdAt instanceof Date &&
          created.updatedAt instanceof Date &&
          created.updatedAt.getTime() >= created.createdAt.getTime(),
        "Invalid timestamps",
      );

      pass("Timestamp values");

      const found = await tx.systemSetting.findUnique({
        where: {
          key: testKey,
        },
      });

      assert(found?.id === created.id, "Read failed");

      pass("Read setting by unique key");

      assert(
        found !== null &&
          found.value !== null &&
          typeof found.value === "object" &&
          !Array.isArray(found.value) &&
          found.value.enabled === true &&
          found.value.count === 42,
        "JSONB value mismatch",
      );

      pass("JSONB object persistence");

      const updated = await tx.systemSetting.update({
        where: {
          id: created.id,
        },
        data: {
          value: false,
          group: SettingGroup.SYSTEM,
          description: "Updated verification setting",
        },
      });

      assert(
        updated.value === false &&
          updated.group === SettingGroup.SYSTEM &&
          updated.description === "Updated verification setting",
        "Update failed",
      );

      pass("Update setting");

      const grouped = await tx.systemSetting.findMany({
        where: {
          key: testKey,
          group: SettingGroup.SYSTEM,
        },
      });

      assert(grouped.length === 1, "Group filter failed");

      pass("Filter settings by group");

      await tx.systemSetting.delete({
        where: {
          id: created.id,
        },
      });

      const deleted = await tx.systemSetting.findUnique({
        where: {
          id: created.id,
        },
      });

      assert(deleted === null, "Delete failed");

      pass("Delete setting");

      await tx.systemSetting.create({
        data: {
          key: testKey,
          value: "rollback verification",
        },
      });

      throw new RollbackVerification();
    });
  });

  const remaining = await prisma.systemSetting.count({
    where: {
      key: testKey,
    },
  });

  assert(remaining === 0, "Transaction rollback failed");

  pass("Transaction rollback leaves no test records");

  let duplicateRejected = false;

  try {
    await prisma.$transaction(async (tx) => {
      await tx.systemSetting.create({
        data: {
          key: testKey,
          value: true,
        },
      });

      await tx.systemSetting.create({
        data: {
          key: testKey,
          value: false,
        },
      });

      throw new RollbackVerification();
    });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      duplicateRejected = true;
    } else if (!(error instanceof RollbackVerification)) {
      throw error;
    }
  }

  assert(duplicateRejected, "Unique key constraint was not enforced");

  pass("Unique key constraint");

  assert(
    (await prisma.systemSetting.count({
      where: {
        key: testKey,
      },
    })) === 0,
    "Duplicate constraint test left records",
  );

  pass("Constraint failure rollback");
} catch (error) {
  console.error("[SETTINGS_SMOKE] FAIL:", {
    name: error instanceof Error ? error.name : "UnknownError",
    code: error instanceof Error && "code" in error ? error.code : "UNKNOWN",
  });

  process.exitCode = 1;
} finally {
  try {
    await disconnectDatabase();

    pass("Database graceful disconnection");
  } catch {
    console.error("[SETTINGS_SMOKE] FAIL: Database disconnection");

    process.exitCode = 1;
  }
}

console.log(`[SETTINGS_SMOKE] ${passed}/14 checks passed`);

if (passed !== 14) {
  process.exitCode = 1;
}
