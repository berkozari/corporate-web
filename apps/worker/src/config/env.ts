import "dotenv/config";

import { envSchema } from "./env.schema.js";

const result = envSchema.safeParse(process.env);

if (!result.success) {
  console.error(
    "Invalid worker environment configuration",
    result.error.issues.map((issue) => ({
      field: issue.path.join("."),
      message: issue.message,
    })),
  );

  throw new Error("Worker environment validation failed");
}

export const env = result.data;
