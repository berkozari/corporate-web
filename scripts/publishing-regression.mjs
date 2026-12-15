import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

export const stages = [
  "build:contracts",
  "db:migrate:status",
  "db:generate",
  "db:migrate:diff",
  "publishing:test:workflow",
  "publishing:test:snapshot",
  "publishing:test:preview",
  "publishing:test:schedule",
  "publishing:test:outbox",
  "publishing:test:recovery",
  "publishing:test:lifecycle",
  "publishing:test:ui",
  "publishing:verify:cache",
  "db:smoke:revision-models",
  "pages:smoke:revision-workflow",
  "pages:smoke:revision-publication",
  "pages:smoke:revision-preview",
  "pages:smoke:revision-schedule",
  "pages:smoke:revision-outbox",
  "pages:smoke:revision-recovery",
  "pages:smoke:revision-lifecycle",
  "publishing:e2e",
];
export function runStages(run, log = console.log) {
  let passed = 0;
  for (const name of stages) {
    log(`[PUBLISHING_REGRESSION] RUN ${passed + 1}/${stages.length}: ${name}`);
    const result = run(name);
    if (result.error || result.signal || result.status !== 0) {
      log(`[PUBLISHING_REGRESSION] FAIL: ${name}; ${passed}/${stages.length} passed`);
      return 1;
    }
    passed++;
  }
  log(`[PUBLISHING_REGRESSION] ${passed}/${stages.length} stages passed`);
  return 0;
}
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const cwd = fileURLToPath(new URL("../", import.meta.url));
  const pkg = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8"));
  const missing = stages.filter((name) => typeof pkg.scripts?.[name] !== "string");
  if (missing.length) throw new Error(`Missing regression scripts: ${missing.join(", ")}`);
  process.exitCode = runStages((name) =>
    spawnSync("pnpm", ["run", name], { cwd, stdio: "inherit" }),
  );
}
