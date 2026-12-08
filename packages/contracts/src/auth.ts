import { z } from "zod";
import { paginatedResponseSchema } from "./pagination.js";

export const authUserSchema = z.strictObject({
  id: z.uuid(),
  email: z.email(),
  displayName: z.string(),
  role: z.enum(["ADMIN", "EDITOR", "AUTHOR"]),
});
export const csrfTokenSchema = z.string().regex(/^[A-Za-z0-9_-]{43}\.\d{1,12}\.[a-f0-9]{64}$/);
export const csrfResponseSchema = z.strictObject({
  success: z.literal(true),
  data: z.strictObject({ csrfToken: csrfTokenSchema }),
});
export const loginRequestContractSchema = z.strictObject({
  email: z.string(),
  password: z.string().min(1).max(256),
});
export const loginResponseSchema = z.strictObject({
  success: z.literal(true),
  data: z.strictObject({
    user: authUserSchema,
    accessToken: z.string().min(1).max(2048),
    expiresIn: z.number().int().positive().max(900),
    tokenType: z.literal("Bearer"),
    csrfToken: csrfTokenSchema,
  }),
});
export type AuthUser = z.infer<typeof authUserSchema>;
export type LoginRequest = z.infer<typeof loginRequestContractSchema>;
export type LoginData = z.infer<typeof loginResponseSchema>["data"];

export const refreshResponseSchema = loginResponseSchema;
export type RefreshData = z.infer<typeof refreshResponseSchema>["data"];

export const currentUserResponseSchema = z.strictObject({
  success: z.literal(true),
  data: authUserSchema,
});
export const authSessionSummarySchema = z.strictObject({
  id: z.uuid(),
  createdAt: z.iso.datetime(),
  lastUsedAt: z.iso.datetime(),
  expiresAt: z.iso.datetime(),
  isCurrent: z.boolean(),
});
export type AuthSessionSummary = z.infer<typeof authSessionSummarySchema>;
export const authSessionListResponseSchema = paginatedResponseSchema(authSessionSummarySchema);
