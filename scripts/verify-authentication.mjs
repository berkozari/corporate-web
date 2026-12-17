import assert from "node:assert/strict";
import { readFileSync, existsSync, readdirSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { join } from "node:path";
const root = fileURLToPath(new URL("../", import.meta.url));
const read = (file) => readFileSync(join(root, file), "utf8");
let passed = 0;
function check(label, fn) {
  fn();
  passed++;
  console.log(`[AUTHENTICATION_AUDIT] PASS: ${label}`);
}
try {
  for (const file of [
    "config/auth.schema.ts",
    "config/auth.ts",
    "lib/password.ts",
    "lib/jwt.ts",
    "lib/refresh-token.ts",
    "lib/auth-cookie.ts",
    "lib/csrf.ts",
    "lib/login-rate-limit.ts",
    "lib/rate-limit-identity.ts",
    "lib/security-credentials.ts",
    "repositories/user.repository.ts",
    "repositories/auth-session.repository.ts",
    "repositories/refresh-session.repository.ts",
    "repositories/session-management.repository.ts",
    "services/admin-bootstrap.service.ts",
    "services/auth.service.ts",
    "services/refresh.service.ts",
    "services/session-management.service.ts",
    "middlewares/authenticate.middleware.ts",
    "middlewares/authorize.middleware.ts",
    "constants/permissions.ts",
    "routes/auth.routes.ts",
    "routes/refresh.routes.ts",
    "routes/session-management.routes.ts",
    "routes/system-setting.routes.ts",
  ])
    check(`API source ${file}`, () => assert.ok(existsSync(join(root, "apps/api/src", file))));
  const adr = readdirSync(join(root, "docs/adr"));
  for (let i = 15; i <= 24; i++) {
    const prefix = String(i).padStart(4, "0") + "-";
    check(`ADR ${prefix.slice(0, -1)}`, () =>
      assert.equal(adr.filter((name) => name.startsWith(prefix) && name.endsWith(".md")).length, 1),
    );
  }
  for (const name of ["User", "AuthSession", "ConsumedRefreshToken"])
    check(`Prisma model ${name}`, () =>
      assert.match(read("apps/api/prisma/schema.prisma"), new RegExp(`\\bmodel ${name}\\s*\\{`)),
    );
  const api = JSON.parse(read("apps/api/package.json"));
  const pkg = JSON.parse(read("package.json"));
  const ci = read(".github/workflows/ci.yml");
  for (const [command, file] of Object.entries({
    "db:smoke:auth-models": "verify-auth-models.ts",
    "db:smoke:admin-bootstrap": "verify-admin-bootstrap.ts",
    "db:smoke:login": "verify-login.ts",
    "db:smoke:refresh": "verify-refresh.ts",
    "db:smoke:sessions": "verify-session-management.ts",
    "db:smoke:rbac": "verify-rbac.ts",
    "smoke:auth-hardening": "verify-auth-hardening.ts",
    "db:smoke:auth-lifecycle": "verify-auth-lifecycle.ts",
    "db:smoke:bootstrap-race": "verify-bootstrap-race.ts",
  }))
    check(`Smoke registration and CI: ${command}`, () => {
      assert.ok(existsSync(join(root, "apps/api/scripts", file)));
      assert.ok(api.scripts[command]?.includes(file));
      assert.ok(pkg.scripts[command]?.includes(command));
      assert.ok(ci.includes(`pnpm ${command}`));
    });
  check("Audit registered in root and CI", () => {
    assert.ok(pkg.scripts["verify:authentication"]?.includes("verify-authentication.mjs"));
    assert.ok(ci.includes("pnpm verify:authentication"));
  });
  const spec = JSON.parse(read("apps/api/docs/openapi/openapi.json"));
  for (const [path, methods] of Object.entries({
    "/api/v1/auth/csrf": ["get"],
    "/api/v1/auth/login": ["post"],
    "/api/v1/auth/refresh": ["post"],
    "/api/v1/auth/logout": ["post"],
    "/api/v1/auth/logout-all": ["post"],
    "/api/v1/auth/sessions": ["get"],
    "/api/v1/auth/sessions/{id}": ["delete"],
    "/api/v1/users/me": ["get"],
    "/api/v1/admin/settings": ["get", "post"],
    "/api/v1/admin/settings/{key}": ["get", "patch", "delete"],
  }))
    for (const method of methods)
      check(`OpenAPI ${method.toUpperCase()} ${path}`, () =>
        assert.ok(spec.paths?.[path]?.[method]),
      );
  for (const secret of ["AUTH_JWT_SECRET", "AUTH_CSRF_SECRET"])
    check(`Blank secret template ${secret}`, () =>
      assert.match(read("apps/api/.env.example"), new RegExp(`^${secret}=$`, "m")),
    );
  check("No tracked environment secret files", () => {
    const result = spawnSync("git", ["ls-files", "-z"], { cwd: root, encoding: "utf8" });
    assert.equal(result.status, 0);
    const tracked = result.stdout
      .split("\0")
      .filter((file) => /(?:^|\/)\.env(?:\.|$)/.test(file) && !/\.example$/.test(file));
    assert.equal(tracked.length, 0);
  });
  check("Authentication documentation exists", () =>
    assert.ok(existsSync(join(root, "docs/security/authentication.md"))),
  );
  console.log(`[AUTHENTICATION_AUDIT] ${passed}/${passed} checks passed`);
} catch (error) {
  console.error(
    `[AUTHENTICATION_AUDIT] FAIL after ${passed} checks: ${error instanceof Error ? error.message : "Unknown error"}`,
  );
  process.exitCode = 1;
}
