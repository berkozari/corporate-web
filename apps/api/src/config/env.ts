import "dotenv/config";

import { envSchema } from "./env.schema.js";

const result = envSchema.safeParse(process.env);

if (!result.success) {
  const invalidFields = result.error.issues.map((issue) => ({
    field: issue.path.join("."),
    message: issue.message,
  }));

  console.error("Invalid environment configuration", invalidFields);

  throw new Error("Application environment validation failed");
}

if (result.data.AUTH_JWT_SECRET.toLowerCase() === result.data.AUTH_CSRF_SECRET.toLowerCase()) {
  throw new Error("JWT and CSRF signing keys must differ");
}

export const env = result.data;
