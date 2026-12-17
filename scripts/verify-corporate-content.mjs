import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { stages } from "./corporate-regression.mjs";

const path = (name) => new URL(`../${name}`, import.meta.url);
const read = (name) => readFileSync(path(name), "utf8");
const root = JSON.parse(read("package.json"));
const api = JSON.parse(read("apps/api/package.json"));
const ci = read(".github/workflows/ci.yml");
const verify = (label, fn) => {
  fn();
  console.log(`[CORPORATE_CONTENT] PASS: ${label}`);
};
const modules = [
  ["services", "service", "Service"],
  ["projects", "project", "Project"],
  ["case-studies", "case-study", "CaseStudy"],
  ["team-members", "team-member", "TeamMember"],
  ["faqs", "faq", "Faq"],
  ["testimonials", "testimonial", "Testimonial"],
  ["clients", "client", "Client"],
];
verify("Regression inventory and command ordering", () => {
  assert.equal(new Set(stages).size, 25);
  assert.equal(stages.at(-1), "corporate:e2e");
  assert.ok(
    stages.indexOf("db:migrate:diff") < stages.indexOf("db:smoke:corporate-content-models"),
  );
  for (const name of [
    ...stages,
    "corporate:verify",
    "corporate:test:regression",
    "verify:corporate-content",
  ])
    assert.equal(typeof root.scripts[name], "string", name);
});
verify("Database foundation and seven bilingual models", () => {
  assert.ok(
    existsSync(
      path("apps/api/prisma/migrations/20261215150000_corporate_content_foundation/migration.sql"),
    ),
  );
  const schema = read("apps/api/prisma/schema.prisma");
  for (const [, , model] of modules)
    for (const suffix of ["", "Translation"])
      assert.match(schema, new RegExp(`\\bmodel ${model}${suffix}\\s*\\{`));
});
verify("Management contracts, routes, repositories and OpenAPI", () => {
  const spec = read("apps/api/src/docs/openapi.spec.ts");
  const app = read("apps/api/src/app.ts");
  for (const [kind, file, model] of modules) {
    for (const name of [
      `packages/contracts/src/${file}-management.ts`,
      `apps/api/src/modules/corporate-content/${file}.repository.ts`,
      `apps/api/src/modules/corporate-content/${file}.service.ts`,
      `apps/api/src/docs/${file}.openapi.ts`,
    ])
      assert.ok(existsSync(path(name)), name);
    const route = read(`apps/api/src/routes/${file}.routes.ts`);
    assert.ok(route.includes(`/admin/${kind}`) && route.includes("/editorial-batch"), kind);
    assert.ok(app.includes(`create${model}Router`), kind);
    assert.ok(spec.includes(`${file}.openapi`), kind);
  }
  assert.ok(spec.includes("corporate-editorial.openapi"));
});
verify("Isolated HTTP smoke registry and E2E command", () => {
  const registry = read("apps/api/scripts/run-page-http-smoke.mjs");
  const tests = [
    ...modules.map(([kind]) => [kind, kind]),
    ["editorial", "editorial-batch"],
    ["publication", "corporate-publication"],
    ["e2e", "corporate-e2e"],
  ];
  for (const [command, name] of tests) {
    assert.ok(registry.includes(`"${name}"`), name);
    assert.ok(existsSync(path(`apps/api/scripts/verify-page-${name}.ts`)), name);
    assert.equal(
      api.scripts[`corporate:smoke:${command}`],
      `node scripts/run-page-http-smoke.mjs ${name}`,
    );
  }
  assert.ok(root.scripts["corporate:e2e"].includes("web build"));
});
verify("Admin and publication integration inventory", () => {
  const base = "apps/admin/src/features/corporate-content";
  for (const name of [
    "components/ContentLibrary.tsx",
    "components/ContentEditor.tsx",
    "components/EditorialBatch.tsx",
    "services/content.api.ts",
  ])
    assert.ok(existsSync(path(`${base}/${name}`)), name);
  const router = read("apps/admin/src/app/router/router.tsx");
  for (const [kind] of modules) assert.ok(router.includes(kind), kind);
  assert.ok(
    read("apps/admin/src/features/pages/components/PublishingWorkspace.tsx").includes(
      "CorporateImport",
    ),
  );
  assert.ok(read("apps/api/src/routes/revision.routes.ts").includes("/import-corporate"));
  assert.ok(read("apps/api/src/docs/revision.openapi.ts").includes("/import-corporate"));
});
verify("Required CI checks including corporate runtime quality gate", () => {
  for (const name of ["verify:corporate-content", "corporate:test:regression", "corporate:verify"])
    assert.match(ci, new RegExp(`^\\s*run:\\s*pnpm ${name}\\s*$`, "m"));
  assert.match(ci, /^ {2}corporate-runtime:/m);
  const gate = ci.split(/^ {2}quality-gate:/m)[1];
  assert.ok(gate);
  assert.match(gate, /^\s*- corporate-runtime\s*$/m);
  assert.ok(gate.includes("needs.corporate-runtime.result"));
  assert.ok(gate.includes('"$CORPORATE_RESULT" != "success"'));
});
verify("Architecture documentation", () => {
  for (const name of [
    "docs/system-architecture.md",
    "docs/adr/0090-corporate-content-verification.md",
  ])
    assert.ok(existsSync(path(name)), name);
  assert.ok(read("README.md").includes("docs/system-architecture.md"));
});
console.log("[CORPORATE_CONTENT] 7/7 static checks passed (inventory only)");
