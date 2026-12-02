import { env } from "./env.js";

export const databaseConfig = Object.freeze({
  connectionString: env.DATABASE_URL,

  pool: Object.freeze({
    max: env.DATABASE_POOL_MAX,
    connectionTimeoutMillis: env.DATABASE_CONNECTION_TIMEOUT_MS,
    idleTimeoutMillis: env.DATABASE_IDLE_TIMEOUT_MS,
    statement_timeout: env.DATABASE_STATEMENT_TIMEOUT_MS,
  }),
});
