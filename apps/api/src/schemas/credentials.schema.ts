import { z } from "zod";

import { PASSWORD_POLICY } from "../constants/password-policy.js";

export const emailSchema = z.string().trim().toLowerCase().max(254).pipe(z.email());

export const displayNameSchema = z.string().trim().min(2).max(120);

export const passwordInputSchema = z
  .string()
  .min(1)
  .max(PASSWORD_POLICY.maxLength * 2)
  .refine((value) => !/[\uD800-\uDFFF]/u.test(value), "Invalid Unicode password")
  .refine(
    (value) => Array.from(value).length <= PASSWORD_POLICY.maxLength,
    `Password must not exceed ${PASSWORD_POLICY.maxLength} characters`,
  );

export const passwordSchema = passwordInputSchema.refine(
  (value) => Array.from(value).length >= PASSWORD_POLICY.minLength,
  `Password must contain at least ${PASSWORD_POLICY.minLength} characters`,
);

export const bootstrapAdminSchema = z.strictObject({
  email: emailSchema,
  displayName: displayNameSchema,
  password: passwordSchema,
});

export type BootstrapAdminInput = z.input<typeof bootstrapAdminSchema>;
