import { describe, expect, it } from "vitest";

import { databaseEnvSchema } from "../../src/config/database.schema.js";

const validUrl = "postgresql://test_user:test_password@127.0.0.1:5435/corporate_web_test";

describe("database environment configuration", () => {
  it.each([
    validUrl,
    "postgres://user:password@localhost:5432/database",
    "postgresql://user:p%40ssword@localhost:5432/database",
  ])("accepts a valid database URL: %s", (url) => {
    const result = databaseEnvSchema.safeParse({
      DATABASE_URL: url,
    });

    expect(result.success).toBe(true);
  });

  it.each([
    undefined,
    "",
    "invalid-url",
    "https://localhost/database",
    "mysql://user:password@localhost/database",
    "postgresql://localhost/database",
    "postgresql://user:password@localhost",
  ])("rejects an invalid database URL: %s", (url) => {
    const result = databaseEnvSchema.safeParse({
      DATABASE_URL: url,
    });

    expect(result.success).toBe(false);
  });

  it("applies default connection pool settings", () => {
    const result = databaseEnvSchema.parse({
      DATABASE_URL: validUrl,
    });

    expect(result.DATABASE_POOL_MAX).toBe(10);
    expect(result.DATABASE_CONNECTION_TIMEOUT_MS).toBe(5000);
    expect(result.DATABASE_IDLE_TIMEOUT_MS).toBe(30000);
    expect(result.DATABASE_STATEMENT_TIMEOUT_MS).toBe(15000);
  });

  it("coerces environment strings into numbers", () => {
    const result = databaseEnvSchema.parse({
      DATABASE_URL: validUrl,
      DATABASE_POOL_MAX: "20",
      DATABASE_CONNECTION_TIMEOUT_MS: "10000",
      DATABASE_IDLE_TIMEOUT_MS: "60000",
      DATABASE_STATEMENT_TIMEOUT_MS: "30000",
    });

    expect(result.DATABASE_POOL_MAX).toBe(20);
    expect(result.DATABASE_CONNECTION_TIMEOUT_MS).toBe(10000);
    expect(result.DATABASE_IDLE_TIMEOUT_MS).toBe(60000);
    expect(result.DATABASE_STATEMENT_TIMEOUT_MS).toBe(30000);
  });

  it.each([
    ["DATABASE_POOL_MAX", "0"],
    ["DATABASE_POOL_MAX", "51"],
    ["DATABASE_POOL_MAX", "1.5"],
    ["DATABASE_POOL_MAX", "invalid"],
    ["DATABASE_CONNECTION_TIMEOUT_MS", "99"],
    ["DATABASE_CONNECTION_TIMEOUT_MS", "60001"],
    ["DATABASE_IDLE_TIMEOUT_MS", "999"],
    ["DATABASE_STATEMENT_TIMEOUT_MS", "300001"],
  ])("rejects invalid %s values", (key, value) => {
    const result = databaseEnvSchema.safeParse({
      DATABASE_URL: validUrl,
      [key]: value,
    });

    expect(result.success).toBe(false);
  });
});
