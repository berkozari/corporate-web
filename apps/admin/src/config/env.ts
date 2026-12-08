import { z } from "zod";

const environmentSchema = z.object({
  VITE_API_BASE_URL: z.literal("/api/v1").default("/api/v1"),
});

export function parseAdminEnvironment(input: unknown) {
  const result = environmentSchema.safeParse(input);
  if (!result.success) throw new Error("Invalid admin environment configuration");
  return Object.freeze({
    apiBaseUrl: result.data.VITE_API_BASE_URL,
    VITE_API_BASE_URL: result.data.VITE_API_BASE_URL,
  });
}

export const env = parseAdminEnvironment(import.meta.env);
