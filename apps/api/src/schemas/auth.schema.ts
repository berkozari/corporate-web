import { z } from "zod";
import { emailSchema, passwordInputSchema } from "./credentials.schema.js";

export const loginRequestSchema = z.strictObject({
  email: emailSchema,
  password: passwordInputSchema,
});
export type LoginInput = z.infer<typeof loginRequestSchema>;

export const csrfQuerySchema = z.strictObject({
  purpose: z.enum(["login", "session"]).default("login"),
});
