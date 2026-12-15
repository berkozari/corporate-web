import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

export const stages = [
  "build:contracts",
  "db:migrate:status",
  "db:generate",
  "db:migrate:diff",
  "storage:init",
  "blog:test:contracts",
  "blog:test:management",
  "blog:test:taxonomy",
  "blog:test:rich-text",
  "blog:test:ui",
  "blog:test:publication",
  "search:test:contracts",
  "search:test:ranking",
  "blog:test:public",
  "db:smoke:blog-models",
  "db:smoke:blog-publication-models",
  "db:smoke:content-search-models",
  "db:smoke:ranked-search-models",
  "blog:audit:documents",
  "blog:smoke:management",
  "blog:smoke:taxonomy",
  "blog:smoke:publication",
  "search:smoke:repository",
  "search:smoke:ranked",
  "search:benchmark",
  "blog:e2e",
];

export function runStages(run, log = console.log) {
  let passed = 0;
  for (const name of stages) {
    log(`[BLOG_REGRESSION] RUN ${passed + 1}/${stages.length}: ${name}`);
    let result;
    try {
      result = run(name);
    } catch {
      log(`[BLOG_REGRESSION] FAIL: ${name}; ${passed}/${stages.length} passed`);
      return 1;
    }
    if (!result || result.error || result.signal || result.status !== 0) {
      log(`[BLOG_REGRESSION] FAIL: ${name}; ${passed}/${stages.length} passed`);
      return 1;
    }
    passed++;
  }
  log(`[BLOG_REGRESSION] ${passed}/${stages.length} stages passed`);
  return 0;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const cwd = fileURLToPath(new URL("../", import.meta.url));
  const pkg = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8"));
  const missing = stages.filter((name) => typeof pkg.scripts?.[name] !== "string");
  if (missing.length) throw new Error(`Missing regression scripts: ${missing.join(", ")}`);
  process.exitCode = runStages((name) =>
    spawnSync("pnpm", ["run", name], { cwd, stdio: "inherit" }),
  );
}
