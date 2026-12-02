import {
  checkDatabaseConnection,
  connectDatabase,
  disconnectDatabase,
  prisma,
} from "../src/lib/prisma.js";

let passed = 0;

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) {
    throw new Error(message);
  }
}

function pass(message: string): void {
  passed++;
  console.log(`[DATABASE_SMOKE] PASS: ${message}`);
}

try {
  await connectDatabase();
  pass("Prisma database connection");

  const connectionHealthy = await checkDatabaseConnection();

  assert(connectionHealthy, "Database availability check failed");

  pass("Database availability");

  const result = await prisma.$queryRaw<Array<{ value: number }>>`SELECT 1 AS value`;

  assert(result[0]?.value === 1, "Unexpected SQL result");

  pass("SQL query execution");

  const database = await prisma.$queryRaw<
    Array<{ name: string }>
  >`SELECT current_database() AS name`;

  assert(database[0]?.name, "Database name unavailable");

  pass("Current database");

  const version = await prisma.$queryRaw<Array<{ version: string }>>`SELECT version()`;

  assert(version[0]?.version.includes("PostgreSQL"), "Unexpected database engine");

  pass("PostgreSQL engine");

  const transaction = await prisma.$transaction(async (tx) => {
    return tx.$queryRaw<Array<{ value: number }>>`SELECT 42 AS value`;
  });

  assert(transaction[0]?.value === 42, "Transaction execution failed");

  pass("Database transaction");

  const poolResults = await Promise.all(
    Array.from({ length: 5 }, () => prisma.$queryRaw<Array<{ value: number }>>`SELECT 1 AS value`),
  );

  assert(
    poolResults.every((rows) => rows[0]?.value === 1),
    "Concurrent database queries failed",
  );

  pass("Concurrent query execution");
} catch (error) {
  const code = error instanceof Error && "code" in error ? error.code : "UNKNOWN";

  console.error("[DATABASE_SMOKE] FAIL:", {
    name: error instanceof Error ? error.name : "UnknownError",
    code,
  });

  process.exitCode = 1;
} finally {
  try {
    await disconnectDatabase();

    pass("Database graceful disconnection");
  } catch {
    console.error("[DATABASE_SMOKE] FAIL: Database disconnection");

    process.exitCode = 1;
  }
}

console.log(`[DATABASE_SMOKE] ${passed}/8 checks passed`);

if (passed !== 8) {
  process.exitCode = 1;
}
