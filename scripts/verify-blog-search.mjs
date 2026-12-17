import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { stages } from "./blog-regression.mjs";

const path = (name) => new URL(`../${name}`, import.meta.url);
const read = (name) => readFileSync(path(name), "utf8");
const has = (name) => assert.ok(existsSync(path(name)), name);
const root = JSON.parse(read("package.json"));
const api = JSON.parse(read("apps/api/package.json"));
const ci = read(".github/workflows/ci.yml");
let passed = 0;
function verify(label, fn) {
  fn();
  console.log(`[BLOG_SEARCH] PASS ${++passed}: ${label}`);
}
verify("Regression commands and ordering", () => {
  assert.equal(new Set(stages).size, 26);
  assert.equal(stages[0], "build:contracts");
  assert.equal(stages.at(-1), "blog:e2e");
  assert.ok(stages.indexOf("db:migrate:diff") < stages.indexOf("search:benchmark"));
  assert.ok(stages.indexOf("storage:init") < stages.indexOf("blog:e2e"));
  for (const command of [...stages, "blog:verify", "blog:test:regression", "verify:blog-search"]) {
    assert.equal(typeof root.scripts[command], "string", command);
  }
});
verify("Blog models and append-only migration inventory", () => {
  const schema = read("apps/api/prisma/schema.prisma");
  for (const model of [
    "BlogAuthor",
    "BlogPost",
    "BlogPostTranslation",
    "BlogCategory",
    "BlogCategoryTranslation",
    "BlogTag",
    "BlogTagTranslation",
    "BlogPostCategory",
    "BlogPostTag",
    "BlogRevision",
    "BlogPublishedLocale",
  ]) {
    assert.match(schema, new RegExp(`\\bmodel ${model}\\s*\\{`));
  }
  for (const name of [
    "20261215160000_blog_foundation",
    "20261215210000_blog_publication",
    "20261215220000_content_search",
    "20261215230000_ranked_content_search",
  ]) {
    has(`apps/api/prisma/migrations/${name}/migration.sql`);
  }
});
verify("Management, publication, search and public API inventory", () => {
  const app = read("apps/api/src/app.ts");
  const spec = read("apps/api/src/docs/openapi.spec.ts");
  for (const name of [
    "blog-post",
    "blog-author",
    "blog-category",
    "blog-tag",
    "blog-relationships",
    "blog-publication",
    "public-search",
    "public-blog",
  ]) {
    has(`apps/api/src/routes/${name}.routes.ts`);
    has(`apps/api/src/docs/${name}.openapi.ts`);
    assert.ok(app.includes(`${name}.routes`), name);
    assert.ok(spec.includes(`${name}.openapi`), name);
  }
});
verify("Admin and public web integration", () => {
  for (const name of [
    "apps/admin/src/features/blog/components/BlogRichTextEditor.tsx",
    "apps/admin/src/features/blog/components/BlogPublicationPanel.tsx",
    "apps/admin/src/pages/blog/BlogManagementPage.tsx",
    "apps/web/src/features/blog/components/BlogRichText.tsx",
    "apps/web/src/app/[locale]/blog/page.tsx",
    "apps/web/src/app/[locale]/blog/[slug]/page.tsx",
    "apps/web/src/app/[locale]/search/results/page.tsx",
    "apps/web/src/app/api/public-blog-media/[locale]/[slug]/[mediaId]/route.ts",
  ])
    has(name);
});
verify("Search indexes and performance inventory", () => {
  const migration = read("apps/api/prisma/migrations/20261215220000_content_search/migration.sql");
  const benchmark = read("apps/api/scripts/verify-search-performance.mjs");
  for (const kind of ["pages", "blocks", "blog"]) {
    for (const locale of ["en", "tr"]) {
      const index = `idx_search_${kind}_${locale}`;
      assert.ok(migration.includes(index) && benchmark.includes(index), index);
    }
  }
  assert.equal(api.scripts["search:benchmark"], "tsx scripts/verify-search-performance.mjs");
  assert.ok(benchmark.includes("EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON)"));
});
verify("HTTP registry and production E2E", () => {
  const registry = read("apps/api/scripts/run-page-http-smoke.mjs");
  for (const [command, name] of [
    ["blog:smoke:management", "blog-management"],
    ["blog:smoke:taxonomy", "blog-taxonomy"],
    ["blog:smoke:publication", "blog-publication"],
    ["search:smoke:ranked", "ranked-search"],
    ["blog:smoke:public-e2e", "public-blog-e2e"],
  ]) {
    assert.ok(registry.includes(`"${name}"`), name);
    has(`apps/api/scripts/verify-page-${name}.ts`);
    assert.equal(api.scripts[command], `node scripts/run-page-http-smoke.mjs ${name}`);
  }
  assert.ok(root.scripts["blog:e2e"].includes("web build"));
});
verify("CI gate and documentation", () => {
  for (const command of ["verify:blog-search", "blog:test:regression", "blog:verify"]) {
    assert.match(ci, new RegExp(`^\\s*run:\\s*pnpm ${command}\\s*$`, "m"));
  }
  assert.match(ci, /^ {2}blog-runtime:/m);
  const gate = ci.split(/^ {2}quality-gate:/m)[1];
  assert.ok(
    gate.includes("- blog-runtime") &&
      gate.includes("needs.blog-runtime.result") &&
      gate.includes('"$BLOG_RESULT" != "success"'),
  );
  has("docs/adr/0101-blog-search-verification.md");
  has("docs/system-architecture.md");
  assert.ok(read("README.md").includes("docs/system-architecture.md"));
});
console.log(`[BLOG_SEARCH] ${passed}/7 static checks passed (inventory only)`);
