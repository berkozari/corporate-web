import { z } from "zod";

export const loginSchema = z.strictObject({
  email: z
    .string()
    .trim()
    .toLowerCase()
    .max(254)
    .pipe(z.email({ error: "Enter a valid email address." })),

  password: z
    .string()
    .min(1, "Password is required.")
    .max(256, "Password is too long.")
    .refine(
      (value) => Array.from(value).length <= 128 && !/[\uD800-\uDFFF]/u.test(value),
      "Invalid password.",
    ),
});

export type LoginFormValues = z.infer<typeof loginSchema>;
