import { randomUUID } from "node:crypto";

import { connectDatabase, disconnectDatabase } from "../src/lib/prisma.js";

import { withTransaction } from "../src/lib/transaction.js";

import { PrismaSystemSettingRepository } from "../src/repositories/system-setting.repository.js";

import { SystemSettingService } from "../src/services/system-setting.service.js";

class RollbackVerification extends Error {}

let passed = 0;

const key = `verification.test${randomUUID().replaceAll("-", "")}`;

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) {
    throw new Error(message);
  }
}

function pass(message: string): void {
  passed++;

  console.log(`[PAGINATION_SMOKE] PASS: ${message}`);
}

try {
  await connectDatabase();

  try {
    await withTransaction(async (client) => {
      const repository = new PrismaSystemSettingRepository(client);

      const service = new SystemSettingService(repository);

      const first = await service.listPage({
        page: 1,
        limit: 2,
        sortBy: "key",
        sortOrder: "asc",
      });

      assert(first.items.length === 2, "Unexpected first page size");

      pass("First page limit");

      assert(
        first.pagination.total >= 7 &&
          first.pagination.totalPages === Math.ceil(first.pagination.total / 2),
        "Incorrect pagination metadata",
      );

      pass("Total count and page count");

      const second = await service.listPage({
        page: 2,
        limit: 2,
        sortBy: "key",
        sortOrder: "asc",
      });

      assert(
        second.items.length === 2 &&
          second.items.every((item) => first.items.every((previous) => previous.id !== item.id)),
        "Page overlap detected",
      );

      pass("Pagination offset");

      assert(
        first.pagination.hasNextPage &&
          !first.pagination.hasPreviousPage &&
          second.pagination.hasPreviousPage,
        "Incorrect page navigation metadata",
      );

      pass("Page navigation metadata");

      const filtered = await service.listPage({
        group: "SEO",
        limit: 100,
      });

      const filteredCount = await client.systemSetting.count({
        where: { group: "SEO" },
      });

      assert(
        filtered.pagination.total === filteredCount &&
          filteredCount >= 2 &&
          filtered.items.every((item) => item.group === "SEO"),
        "Group filtering failed",
      );

      pass("Filtered records and total");

      const ascending = await service.listPage({
        sortBy: "key",
        sortOrder: "asc",
        limit: 1,
      });

      const descending = await service.listPage({
        sortBy: "key",
        sortOrder: "desc",
        limit: 1,
      });

      const firstItem = ascending.items[0];
      const lastItem = descending.items[0];

      const expectedFirst = await client.systemSetting.findFirst({
        orderBy: { key: "asc" },
      });

      const expectedLast = await client.systemSetting.findFirst({
        orderBy: { key: "desc" },
      });

      assert(
        firstItem &&
          lastItem &&
          firstItem.id !== lastItem.id &&
          firstItem.id === expectedFirst?.id &&
          lastItem.id === expectedLast?.id,
        "Sorting failed",
      );

      pass("Ascending and descending sorting");

      const beyondLast = await service.listPage({
        page: first.pagination.total + 1,
        limit: 1,
      });

      assert(
        beyondLast.items.length === 0 && !beyondLast.pagination.hasNextPage,
        "Unexpected out-of-range page",
      );

      pass("Out-of-range page");

      await service.create({
        key,
        value: true,
      });

      const updatedPage = await service.listPage({
        limit: 2,
      });

      assert(
        updatedPage.pagination.total === first.pagination.total + 1,
        "Count did not include transaction record",
      );

      pass("Transaction-scoped pagination");

      throw new RollbackVerification();
    });

    throw new Error("Expected rollback");
  } catch (error) {
    if (!(error instanceof RollbackVerification)) {
      throw error;
    }
  }

  await withTransaction(async (client) => {
    const remaining = await client.systemSetting.findUnique({
      where: { key },
    });

    assert(remaining === null, "Rollback left a verification record");
  });

  pass("Transaction rolled back");
} catch (error) {
  console.error("[PAGINATION_SMOKE] FAIL:", {
    name: error instanceof Error ? error.name : "UnknownError",
    code: error instanceof Error && "code" in error ? error.code : "UNKNOWN",
    completedChecks: passed,
  });

  process.exitCode = 1;
} finally {
  try {
    await disconnectDatabase();

    pass("Database graceful disconnection");
  } catch {
    console.error("[PAGINATION_SMOKE] FAIL: Disconnect");

    process.exitCode = 1;
  }
}

console.log(`[PAGINATION_SMOKE] ${passed}/10 checks passed`);

if (passed !== 10) {
  process.exitCode = 1;
}
