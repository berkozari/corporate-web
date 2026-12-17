import { emailOutboxFlagsSchema } from "../modules/email/email-outbox-policy.js";
import { redisEnvSchema } from "./redis.schema.js";
import { z } from "zod";
import { canonicalProxyIp } from "./trusted-proxy.js";
import { authEnvSchema } from "./auth.schema.js";
import { databaseEnvSchema } from "./database.schema.js";

const httpOriginSchema = z.string().refine((value) => {
  if (!URL.canParse(value)) {
    return false;
  }

  const url = new URL(value);

  return ["http:", "https:"].includes(url.protocol) && url.origin === value;
}, "Expected a valid HTTP origin");

export const envSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),

  HOST: z.string().min(1).default("127.0.0.1"),

  PORT: z.coerce.number().int().min(1).max(65535).default(4000),

  LOG_LEVEL: z.enum(["fatal", "error", "warn", "info", "debug", "trace", "silent"]).default("info"),

  CORS_ORIGINS: z
    .string()
    .default("http://localhost:3000,http://localhost:5173")
    .transform((value) =>
      value
        .split(",")
        .map((origin) => origin.trim())
        .filter(Boolean),
    )
    .pipe(z.array(httpOriginSchema).min(1)),

  // Empty by default. Only the immediate, explicitly trusted reverse proxy is accepted.
  TRUSTED_PROXY_IPS: z
    .string()
    .default("")
    .transform((value) => (value.trim() ? value.split(",").map((ip) => ip.trim()) : []))
    .pipe(z.array(z.string().refine((ip) => canonicalProxyIp(ip) !== null)).max(16)),

  BODY_LIMIT: z
    .string()
    .regex(/^[1-9]\d*(b|kb|mb)$/i)
    .default("1mb"),

  CAREER_PRIVACY_NOTICE_VERSION: z
    .string()
    .min(1)
    .max(64)
    .refine((value) => /^[A-Za-z0-9][A-Za-z0-9._-]*$/.exec(value)?.[0] === value)
    .optional(),

  CONTACT_PRIVACY_NOTICE_VERSION: z
    .string()
    .min(1)
    .max(64)
    .refine((value) => /^[A-Za-z0-9][A-Za-z0-9._-]*$/.exec(value)?.[0] === value)
    .optional(),

  SHUTDOWN_TIMEOUT_MS: z.coerce.number().int().positive().max(60_000).default(10_000),
  MONITORING_SYSTEM_QUEUE_PREFIX: z
    .string()
    .regex(/^[a-zA-Z0-9_-]+$/)
    .max(100)
    .default("corporate-web"),

  ...emailOutboxFlagsSchema.shape,
  ...databaseEnvSchema.shape,
  ...redisEnvSchema.shape,
  ...authEnvSchema.shape,
});

export type Env = z.infer<typeof envSchema>;
