import { randomBytes } from "node:crypto";
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { loadEnvFile } from "node:process";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const names = new Set([
  "services",
  "blog-management",
  "blog-taxonomy",
  "blog-publication",
  "ranked-search",
  "public-blog-e2e",
  "contact-submission",
  "contact-abuse",
  "contact-management",
  "job-opening",
  "job-application",
  "email-outbox",
  "editorial-batch",
  "corporate-publication",
  "corporate-e2e",
  "projects",
  "case-studies",
  "team-members",
  "faqs",
  "testimonials",
  "clients",
  "publishing-e2e",
  "revision-lifecycle",
  "revision-recovery",
  "revision-outbox",
  "revision-schedule",
  "revision-preview",
  "revision-publication",
  "revision-workflow",
  "translations",
  "block-translations",
  "public",
  "localization-e2e",
  "localization-readiness",
  "crud",
  "slug",
  "publication",
  "seo",
  "media-http",
  "blocks",
  "block-media",
]);
const api = fileURLToPath(new URL("../", import.meta.url));

export function createSmokeEnv(source) {
  const db = new URL(source.DATABASE_URL ?? "");
  const redis = new URL(source.REDIS_URL ?? "");
  const local = (url) => ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
  if (
    (source.NODE_ENV && !["development", "test"].includes(source.NODE_ENV)) ||
    !["postgres:", "postgresql:"].includes(db.protocol) ||
    !local(db) ||
    db.port !== "5435" ||
    !["/corporate_web", "/corporate_web_test"].includes(db.pathname) ||
    redis.protocol !== "redis:" ||
    !local(redis) ||
    redis.port !== "6382"
  )
    throw new Error("Local development PostgreSQL and Redis required");
  // The real limiter hashes its identities with this key. A fresh key gives
  // each smoke process an independent budget without resetting Redis data.
  const key = randomBytes(32).toString("hex");
  return { ...source, AUTH_CSRF_SECRET: key, PAGE_SMOKE_CSRF_KEY: key };
}

function main() {
  const [name, ...rest] = process.argv.slice(2);
  if (!names.has(name) || rest.length) throw new Error("Unknown page HTTP smoke test");
  const envFile = resolve(api, ".env");
  if (existsSync(envFile)) loadEnvFile(envFile);
  const env = createSmokeEnv(process.env);
  env.EMAIL_OUTBOX_ENABLED = name === "email-outbox" ? "true" : "false";
  env.EMAIL_ACKNOWLEDGMENTS_ENABLED = name === "email-outbox" ? "true" : "false";
  if (name === "email-outbox") {
    env.CONTACT_PRIVACY_NOTICE_VERSION = "contact-smoke-v1";
    env.CAREER_PRIVACY_NOTICE_VERSION = "career-smoke-v1";
  }
  if (name === "contact-submission" || name === "contact-abuse")
    env.CONTACT_PRIVACY_NOTICE_VERSION = "contact-smoke-v1";
  if (name === "job-application") env.CAREER_PRIVACY_NOTICE_VERSION = "career-smoke-v1";
  console.log(`[PAGE_HTTP_SMOKE] ${name}: independent rate limit budget`);
  const result = spawnSync(
    "pnpm",
    [
      "exec",
      "tsx",
      name === "block-translations"
        ? "scripts/verify-block-translations.ts"
        : name === "public"
          ? "scripts/verify-public-pages.ts"
          : `scripts/verify-page-${name}.ts`,
    ],
    {
      cwd: api,
      env,
      stdio: "inherit",
    },
  );
  if (result.error || result.status !== 0) process.exitCode = result.status || 1;
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    main();
  } catch {
    console.error("[PAGE_HTTP_SMOKE] FAIL: invalid configuration or launch");
    process.exitCode = 1;
  }
}
