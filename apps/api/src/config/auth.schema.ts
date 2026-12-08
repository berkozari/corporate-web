import { z } from "zod";

export const authEnvSchema = z.object({
  AUTH_CSRF_SECRET: z
    .string()
    .regex(/^[a-fA-F0-9]{64}$/, { message: "Expected a 32-byte hexadecimal CSRF key" }),
  AUTH_JWT_SECRET: z.string().regex(/^[a-fA-F0-9]{64}$/, {
    message: "Expected a 32-byte hexadecimal signing key",
  }),

  AUTH_ACCESS_TOKEN_TTL_SECONDS: z.coerce.number().int().min(60).max(900).default(900),

  AUTH_SESSION_TTL_SECONDS: z.coerce.number().int().min(3600).max(604800).default(604800),
});
