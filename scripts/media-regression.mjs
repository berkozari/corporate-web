import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
const root = fileURLToPath(new URL("../", import.meta.url));
// Local fixtures only. Keep normal workers stopped; smoke tests use isolated records.
const checks = [
  ["build:contracts"],
  ["--filter", "@corporate-web/api", "db:generate"],
  ["db:smoke:media-models"],
  ["storage:init"],
  ["storage:smoke"],
  ["storage:smoke:upload"],
  ["media:smoke:upload"],
  ["media:smoke:lifecycle"],
  ["media:smoke:processing"],
  ["media:smoke:queue"],
  ["media:smoke:library"],
  ["storage:cors:admin"],
  ["media:smoke:deletion"],
];
for (const [index, args] of checks.entries()) {
  console.log(`[MEDIA_REGRESSION] ${index + 1}/${checks.length}: pnpm ${args.join(" ")}`);
  const result = spawnSync("pnpm", args, { cwd: root, stdio: "inherit" });
  if (result.error || result.status !== 0) {
    console.error(`[MEDIA_REGRESSION] FAIL: ${args.join(" ")}`);
    process.exit(result.status || 1);
  }
}
console.log(`[MEDIA_REGRESSION] PASS: ${checks.length}/${checks.length} commands`);
