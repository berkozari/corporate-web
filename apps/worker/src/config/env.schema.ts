import { z } from "zod";

export const envSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),

  LOG_LEVEL: z.enum(["fatal", "error", "warn", "info", "debug", "trace", "silent"]).default("info"),

  REDIS_HOST: z.string().min(1).default("127.0.0.1"),

  REDIS_PORT: z.coerce.number().int().min(1).max(65535).default(6382),

  REDIS_DB: z.coerce.number().int().min(0).max(15).default(0),

  REDIS_PASSWORD: z.string().default(""),

  QUEUE_PREFIX: z
    .string()
    .regex(/^[a-zA-Z0-9_-]+$/)
    .default("corporate-web"),

  WORKER_CONCURRENCY: z.coerce.number().int().min(1).max(20).default(2),

  SHUTDOWN_TIMEOUT_MS: z.coerce.number().int().positive().max(120_000).default(15_000),
});

export type Env = z.infer<typeof envSchema>;
