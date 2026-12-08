import { z } from "zod";

const loopback = new Set(["127.0.0.1", "localhost", "[::1]"]);
export const storageEnvSchema = z
  .object({
    NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
    S3_ENDPOINT: z.string().refine((value) => {
      if (!URL.canParse(value)) return false;
      const url = new URL(value);
      return (
        url.origin === value &&
        ["http:", "https:"].includes(url.protocol) &&
        (url.protocol === "https:" || loopback.has(url.hostname))
      );
    }, "Expected HTTPS or loopback HTTP origin"),
    S3_REGION: z
      .string()
      .regex(/^[a-z0-9-]{1,64}$/)
      .default("us-east-1"),
    S3_ACCESS_KEY: z.string().min(1).max(256).regex(/^\S+$/),
    S3_SECRET_KEY: z.string().min(1).max(256).regex(/^\S+$/),
    S3_BUCKET: z
      .string()
      .regex(/^[a-z][a-z0-9-]{1,61}[a-z0-9]$/)
      .default("corporate-web-media"),
    S3_FORCE_PATH_STYLE: z
      .enum(["true", "false"])
      .default("true")
      .transform((value) => value === "true"),
  })
  .refine((value) => value.NODE_ENV !== "production" || value.S3_ENDPOINT.startsWith("https://"), {
    path: ["S3_ENDPOINT"],
    message: "Production storage requires HTTPS",
  });

export type StorageConfig = z.infer<typeof storageEnvSchema>;
export function parseStorageConfig(input: unknown = process.env): StorageConfig {
  const result = storageEnvSchema.safeParse(input);
  if (!result.success) throw new Error("Invalid storage configuration");
  return result.data;
}

export function assertLocalStorage(config: StorageConfig): void {
  const endpoint = new URL(config.S3_ENDPOINT);
  if (
    config.NODE_ENV === "production" ||
    !loopback.has(endpoint.hostname) ||
    endpoint.port !== "9004" ||
    config.S3_BUCKET !== "corporate-web-media"
  ) {
    throw new Error(
      "Storage maintenance requires the local corporate-web-media bucket on port 9004",
    );
  }
}
