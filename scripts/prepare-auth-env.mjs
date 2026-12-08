import { randomBytes } from "node:crypto";
import { chmodSync, existsSync, readFileSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { parseEnv } from "node:util";

const file = "apps/api/.env";
if (!existsSync(file)) throw new Error("API environment file is missing");
const ignored = spawnSync("git", ["check-ignore", "-q", "--no-index", file]);
const tracked = spawnSync("git", ["ls-files", "--", file], { encoding: "utf8" });
if (ignored.status !== 0 || tracked.status !== 0 || tracked.stdout.trim() !== "")
  throw new Error("API environment file is not protected by Git");
let content = readFileSync(file, "utf8");
let changed = false;
for (const key of ["AUTH_JWT_SECRET", "AUTH_CSRF_SECRET"]) {
  const assignments =
    content.match(new RegExp(`^[ \\t]*(?:export[ \\t]+)?${key}[ \\t]*=.*$`, "gm")) ?? [];
  if (assignments.length > 1) throw new Error(`Duplicate ${key} configuration`);
  const existing = parseEnv(content)[key];
  if (existing) {
    if (!/^[a-fA-F0-9]{64}$/.test(existing)) throw new Error(`Invalid ${key} configuration`);
    console.log(`[AUTH_ENV] PASS: Existing ${key} preserved`);
    continue;
  }
  const assignment = `${key}=${randomBytes(32).toString("hex")}`;
  content =
    assignments.length === 1
      ? content.replace(assignments[0], assignment)
      : content.trimEnd() + "\n" + assignment + "\n";
  changed = true;
  console.log(`[AUTH_ENV] Prepared ${key}`);
}
const values = parseEnv(content);
if (values.AUTH_JWT_SECRET.toLowerCase() === values.AUTH_CSRF_SECRET.toLowerCase())
  throw new Error("JWT and CSRF secrets must differ");
chmodSync(file, 0o600);
if (changed) writeFileSync(file, content, { mode: 0o600 });
console.log("[AUTH_ENV] PASS: Signing keys configured");
