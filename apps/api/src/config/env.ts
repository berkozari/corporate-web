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

export const env = result.data;
