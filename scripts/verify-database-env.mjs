import { loadEnvFile } from "node:process";

try {
  loadEnvFile("apps/api/.env");

  const value = process.env.DATABASE_URL;

  if (!value || !URL.canParse(value)) {
    throw new Error("Missing or invalid DATABASE_URL");
  }

  const url = new URL(value);

  if (!["postgres:", "postgresql:"].includes(url.protocol)) {
    throw new Error("Invalid database protocol");
  }

  if (!url.hostname || !url.username || url.pathname.length <= 1) {
    throw new Error("Incomplete database configuration");
  }

  console.log("[DATABASE_ENV] PASS: PostgreSQL protocol");
  console.log("[DATABASE_ENV] Host:", url.hostname);
  console.log("[DATABASE_ENV] Port:", url.port || "5432");
  console.log("[DATABASE_ENV] Database:", url.pathname.slice(1));
  console.log("[DATABASE_ENV] Credentials: REDACTED");
  console.log("[DATABASE_ENV] PASS");
} catch {
  console.error("[DATABASE_ENV] FAIL: Invalid database environment configuration");
  process.exitCode = 1;
}
