import { z } from "zod";

const databaseUrlSchema = z
  .string()
  .trim()
  .min(1)
  .refine(
    (value) => {
      if (!URL.canParse(value)) {
        return false;
      }

      const url = new URL(value);

      return (
        ["postgres:", "postgresql:"].includes(url.protocol) &&
        url.hostname.length > 0 &&
        url.username.length > 0 &&
        url.pathname.length > 1
      );
    },
    {
      message: "Invalid PostgreSQL connection URL",
    },
  );

export const databaseEnvSchema = z.object({
  DATABASE_URL: databaseUrlSchema,

  DATABASE_POOL_MAX: z.coerce.number().int().min(1).max(50).default(10),

  DATABASE_CONNECTION_TIMEOUT_MS: z.coerce.number().int().min(100).max(60000).default(5000),

  DATABASE_IDLE_TIMEOUT_MS: z.coerce.number().int().min(1000).max(600000).default(30000),

  DATABASE_STATEMENT_TIMEOUT_MS: z.coerce.number().int().min(100).max(300000).default(15000),
});

export type DatabaseEnv = z.infer<typeof databaseEnvSchema>;
