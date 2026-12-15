import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

export const stages = [
  "build:contracts",
  "db:migrate:status",
  "db:generate",
  "db:migrate:diff",
  "corporate:test:contracts",
  "corporate:test:services",
  "corporate:test:projects",
  "corporate:test:team-members",
  "corporate:test:references",
  "corporate:test:portfolio-ui",
  "corporate:test:references-ui",
  "corporate:test:editorial",
  "corporate:test:editorial-ui",
  "corporate:test:publication",
  "db:smoke:corporate-content-models",
  "corporate:smoke:services",
  "corporate:smoke:projects",
  "corporate:smoke:case-studies",
  "corporate:smoke:team-members",
  "corporate:smoke:faqs",
  "corporate:smoke:testimonials",
  "corporate:smoke:clients",
  "corporate:smoke:editorial",
  "corporate:smoke:publication",
  "corporate:e2e",
];

export function runStages(run, log = console.log) {
  let passed = 0;
  for (const name of stages) {
    log(`[CORPORATE_REGRESSION] RUN ${passed + 1}/${stages.length}: ${name}`);
    let result;
    try {
      result = run(name);
    } catch {
      log(`[CORPORATE_REGRESSION] FAIL: ${name}; ${passed}/${stages.length} passed`);
      return 1;
    }
    if (!result || result.error || result.signal || result.status !== 0) {
      log(`[CORPORATE_REGRESSION] FAIL: ${name}; ${passed}/${stages.length} passed`);
      return 1;
    }
    passed++;
  }
  log(`[CORPORATE_REGRESSION] ${passed}/${stages.length} stages passed`);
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
