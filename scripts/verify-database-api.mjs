import { existsSync, readFileSync, statSync } from "node:fs";

import { spawnSync } from "node:child_process";

let passed = 0;
let failed = 0;

function check(condition, label) {
  if (condition) {
    passed++;
    console.log(`[DATABASE_API] PASS: ${label}`);
  } else {
    failed++;
    console.error(`[DATABASE_API] FAIL: ${label}`);
  }
}

function isNonEmptyFile(file) {
  return existsSync(file) && statSync(file).isFile() && statSync(file).size > 0;
}

function git(...args) {
  return spawnSync("git", args, {
    encoding: "utf8",
  });
}

const files = [
  "apps/api/src/config/database.schema.ts",
  "apps/api/src/config/database.ts",
  "apps/api/src/config/redis.schema.ts",
  "apps/api/src/lib/prisma.ts",
  "apps/api/src/lib/transaction.ts",
  "apps/api/prisma7.config.ts",
  "apps/api/prisma/schema.prisma",
  "apps/api/prisma/seed.ts",
  "apps/api/prisma/seeds/system-settings.seed.ts",
  "apps/api/src/types/system-setting.types.ts",
  "apps/api/src/schemas/system-setting.schema.ts",
  "apps/api/src/repositories/system-setting.repository.ts",
  "apps/api/src/repositories/interfaces/system-setting.repository.interface.ts",
  "apps/api/src/services/system-setting.service.ts",
  "apps/api/src/mappers/system-setting.mapper.ts",
  "apps/api/src/modules/system-setting.module.ts",
  "apps/api/src/constants/error-codes.ts",
  "apps/api/src/utils/api-response.ts",
  "apps/api/src/utils/normalize-error.ts",
  "apps/api/src/utils/safe-error-message.ts",
  "apps/api/src/errors/request-validation.error.ts",
  "apps/api/src/middlewares/validate-request.middleware.ts",
  "apps/api/src/schemas/pagination.schema.ts",
  "apps/api/src/utils/pagination.ts",
  "packages/contracts/src/pagination.ts",
  "apps/api/src/docs/openapi.schemas.ts",
  "apps/api/src/docs/openapi.spec.ts",
  "apps/api/src/docs/openapi.router.ts",
  "apps/api/docs/openapi/openapi.json",
  "apps/api/scripts/export-openapi.ts",
  "apps/api/src/health/dependency-probe.ts",
  "apps/api/src/health/readiness.service.ts",
  "apps/api/src/health/readiness.router.ts",
  "apps/api/src/lib/safe-http-serializers.ts",
  "apps/api/scripts/verify-database.ts",
  "apps/api/scripts/verify-system-settings.ts",
  "apps/api/scripts/verify-system-setting-service.ts",
  "apps/api/scripts/verify-pagination.ts",
  "scripts/verify-readiness.mjs",
  "apps/api/tests/integration/api-response-error.test.ts",
  "apps/api/tests/integration/request-validation.test.ts",
  "apps/api/tests/integration/openapi.test.ts",
  "apps/api/tests/integration/readiness.test.ts",
  "apps/api/tests/unit/redis-env.test.ts",
  "apps/api/tests/unit/dependency-probe.test.ts",
  "apps/api/tests/unit/safe-http-serializers.test.ts",
  "docs/adr/0007-database-access-strategy.md",
  "docs/adr/0008-database-modeling-standards.md",
  "docs/adr/0012-request-validation-and-pagination.md",
  "docs/adr/0013-openapi-documentation.md",
  "docs/adr/0014-logging-health-and-readiness.md",
  "docs/api/response-standards.md",
  "docs/api/pagination-standards.md",
  "docs/api/openapi-guide.md",
  "docs/api/health-and-readiness.md",
  "docs/database/README.md",
];

for (const file of files) {
  check(isNonEmptyFile(file), file);
}

const requiredScripts = [
  "db:generate",
  "db:validate",
  "db:migrate:create",
  "db:migrate:dev",
  "db:migrate:deploy",
  "db:migrate:status",
  "db:migrate:diff",
  "db:seed",
  "db:smoke",
  "db:smoke:settings",
  "db:smoke:service",
  "db:smoke:pagination",
  "docs:generate",
  "docs:lint",
  "docs:check",
  "smoke:readiness",
  "smoke:http",
  "smoke:worker",
];

const root = JSON.parse(readFileSync("package.json", "utf8"));

for (const name of requiredScripts) {
  check(
    typeof root.scripts?.[name] === "string" && root.scripts[name].trim().length > 0,
    `Root script: ${name}`,
  );
}

const api = JSON.parse(readFileSync("apps/api/package.json", "utf8"));

check(Boolean(api.dependencies?.ioredis), "API Redis runtime dependency");

check(Boolean(api.dependencies?.["swagger-ui-express"]), "API Swagger UI runtime dependency");

check(Boolean(root.devDependencies?.["@redocly/cli"]), "OpenAPI validation dependency");

const workflow = readFileSync(".github/workflows/ci.yml", "utf8");

const ciCommands = [
  "pnpm db:migrate:deploy",
  "pnpm db:migrate:status",
  "pnpm db:migrate:diff",
  "pnpm db:seed",
  "pnpm db:smoke",
  "pnpm db:smoke:settings",
  "pnpm db:smoke:service",
  "pnpm db:smoke:pagination",
  "pnpm docs:check",
  "pnpm smoke:readiness",
  "pnpm smoke:http",
  "pnpm smoke:worker",
];

for (const command of ciCommands) {
  const escaped = command.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

  check(
    new RegExp(`^\\s*(?:run:\\s*)?${escaped}(?:\\s|$)`, "m").test(workflow),
    `CI command: ${command}`,
  );
}

const apiExample = readFileSync("apps/api/.env.example", "utf8");

for (const key of ["DATABASE_URL", "REDIS_URL"]) {
  check(new RegExp(`^${key}=.+`, "m").test(apiExample), `API environment template: ${key}`);
}

const privateFiles = [
  ".env",
  "apps/api/.env",
  "apps/worker/.env",
  "apps/api/src/generated/prisma/client.ts",
];

for (const file of privateFiles) {
  check(git("check-ignore", "-q", "--no-index", file).status === 0, `Git ignored: ${file}`);

  const tracked = git("ls-files", "--", file);

  check(tracked.status === 0 && tracked.stdout.trim() === "", `Not tracked: ${file}`);
}

const publicFiles = [
  "apps/api/.env.example",
  "apps/api/prisma/schema.prisma",
  "apps/api/docs/openapi/openapi.json",
];

for (const file of publicFiles) {
  check(git("check-ignore", "-q", "--no-index", file).status === 1, `Git trackable: ${file}`);
}

check(git("diff", "--check").status === 0, "Git diff whitespace validation");

console.log(`\n[DATABASE_API] ${passed}/${passed + failed} checks passed`);

if (failed > 0) {
  process.exitCode = 1;
} else {
  console.log("[DATABASE_API] PASS: Database and API architecture audit");
}
