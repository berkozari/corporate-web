import { z } from "zod";

const integer = (fallback: string, max: number) =>
  z
    .string()
    .regex(/^[1-9]\d{0,3}$/)
    .default(fallback)
    .transform(Number)
    .pipe(z.number().int().min(1).max(max));

export const analyticsRetentionSchema = z.object({
  ANALYTICS_RETENTION_DAYS: integer("90", 3650),
  AUDIT_RETENTION_DAYS: integer("365", 3650),
  ANALYTICS_RETENTION_BATCH_SIZE: integer("500", 1000),
  ANALYTICS_RETENTION_ENABLED: z.enum(["true", "false"]).default("false"),
  ANALYTICS_RETENTION_DRY_RUN: z.enum(["true", "false"]).default("true"),
});
export type AnalyticsRetentionPolicy = z.infer<typeof analyticsRetentionSchema>;

export function retentionMode(policy: AnalyticsRetentionPolicy, args: string[]): boolean {
  if (args.length === 0) return false;
  if (args.length !== 2 || args[0] !== "--apply" || args[1] !== "--offline-confirmed") {
    throw new Error("Invalid analytics retention arguments");
  }
  if (
    policy.ANALYTICS_RETENTION_ENABLED !== "true" ||
    policy.ANALYTICS_RETENTION_DRY_RUN !== "false"
  ) {
    throw new Error("Analytics retention apply disabled");
  }
  return true;
}

export function analyticsRetentionCutoff(now: Date, days: number): Date {
  if (!Number.isFinite(now.getTime()) || !Number.isInteger(days) || days < 1 || days > 3650) {
    throw new Error("Invalid retention cutoff");
  }
  return new Date(now.getTime() - days * 86_400_000);
}

export function assertLocalAnalyticsRetention(databaseUrl: string, nodeEnv: string): void {
  if (!URL.canParse(databaseUrl)) {
    throw new Error("Explicit local development database required");
  }
  const url = new URL(databaseUrl);

  const validQuery = url.search === "" || url.search === "?schema=public";

  if (
    !["development", "test"].includes(nodeEnv) ||
    !["postgresql:", "postgres:"].includes(url.protocol) ||
    !["localhost", "127.0.0.1", "[::1]"].includes(url.hostname) ||
    url.port !== "5435" ||
    !["/corporate_web", "/corporate_web_test"].includes(url.pathname) ||
    !validQuery ||
    url.hash
  ) {
    throw new Error("Explicit local development database required");
  }
}
