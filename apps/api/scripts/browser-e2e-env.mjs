import { randomBytes } from "node:crypto";

export const browserPorts = Object.freeze({ api: 4000, admin: 4197, web: 3197 });
const loopback = (url) => ["127.0.0.1", "localhost", "[::1]"].includes(url.hostname);

export function createBrowserEnv(source) {
  if (source.CORP_017_BROWSER_CONFIRMED !== "true")
    throw new Error("Explicit browser test confirmation required");
  if (source.NODE_ENV && !["development", "test"].includes(source.NODE_ENV))
    throw new Error("Non-production environment required");
  const db = new URL(source.DATABASE_URL ?? "");
  const redis = new URL(source.REDIS_URL ?? "");
  const storage = new URL(source.S3_ENDPOINT ?? "");
  const query = [...db.searchParams.entries()];
  if (
    !["postgres:", "postgresql:"].includes(db.protocol) ||
    !loopback(db) ||
    db.port !== "5435" ||
    db.pathname !== "/corporate_web_test" ||
    db.hash ||
    !db.username ||
    !(
      query.length === 0 ||
      (query.length === 1 && query[0][0] === "schema" && query[0][1] === "public")
    ) ||
    redis.protocol !== "redis:" ||
    !loopback(redis) ||
    redis.port !== "6382" ||
    redis.search ||
    redis.hash ||
    !["", "/", "/0", "/15"].includes(redis.pathname) ||
    storage.protocol !== "http:" ||
    !loopback(storage) ||
    storage.port !== "9004" ||
    storage.origin !== source.S3_ENDPOINT
  )
    throw new Error("Dedicated local test database and local infrastructure required");
  return {
    ...source,
    NODE_ENV: "test",
    AUTH_JWT_SECRET: randomBytes(32).toString("hex"),
    AUTH_CSRF_SECRET: randomBytes(32).toString("hex"),
    HOST: "127.0.0.1",
    PORT: String(browserPorts.api),
    CORS_ORIGINS: `http://127.0.0.1:${browserPorts.admin},http://127.0.0.1:${browserPorts.web}`,
    TRUSTED_PROXY_IPS: "",
    EMAIL_OUTBOX_ENABLED: "false",
    EMAIL_ACKNOWLEDGMENTS_ENABLED: "false",
    CONTACT_CAREER_RETENTION_ENABLED: "false",
    CONTACT_CAREER_RETENTION_DRY_RUN: "true",
    LOG_LEVEL: "silent",
  };
}
