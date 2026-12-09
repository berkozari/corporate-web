import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
const root = fileURLToPath(new URL("../", import.meta.url));
const checks = [
  ["build:contracts"],
  ["--filter", "@corporate-web/api", "db:generate"],
  ["db:smoke:page-models"],
  ["db:smoke:page-repository"],
  ["pages:smoke:crud"],
  ["pages:smoke:slug"],
  ["pages:smoke:publication"],
  ["pages:smoke:seo"],
  ["pages:smoke:media"],
  ["pages:smoke:media-http"],
];
for (const [index, args] of checks.entries()) {
  console.log(`[PAGES_REGRESSION] ${index + 1}/${checks.length}: pnpm ${args.join(" ")}`);
  const result = spawnSync("pnpm", args, { cwd: root, stdio: "inherit" });
  if (result.error || result.status !== 0) {
    console.error(`[PAGES_REGRESSION] FAIL: ${args.join(" ")}`);
    process.exit(result.status || 1);
  }
}
console.log(`[PAGES_REGRESSION] PASS: ${checks.length}/${checks.length} commands`);
