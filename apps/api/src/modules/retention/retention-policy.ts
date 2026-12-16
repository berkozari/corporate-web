import { z } from "zod";

const days = (fallback: string) =>
  z
    .string()
    .regex(/^[1-9]\d{0,3}$/)
    .default(fallback)
    .transform(Number)
    .pipe(z.number().int().min(1).max(3650));
export const retentionSchema = z.object({
  CONTACT_CAREER_RETENTION_ENABLED: z.enum(["true", "false"]).default("false"),
  CONTACT_CAREER_RETENTION_DRY_RUN: z.enum(["true", "false"]).default("true"),
  CONTACT_RETENTION_DAYS: days("365"),
  CAREER_APPLICATION_RETENTION_DAYS: days("180"),
  CAREER_CV_RETENTION_DAYS: days("180"),
  CAREER_ORPHAN_CV_GRACE_HOURS: days("24"),
});
export type RetentionPolicy = z.infer<typeof retentionSchema>;
export const cutoff = (now: Date, days: number) => new Date(now.getTime() - days * 86_400_000);
export function mayApply(policy: RetentionPolicy, args: string[]): boolean {
  if (args.length === 0) return false;
  if (args.length !== 2 || args[0] !== "--apply" || args[1] !== "--offline-confirmed")
    throw new Error("Invalid retention arguments");
  if (
    policy.CONTACT_CAREER_RETENTION_ENABLED !== "true" ||
    policy.CONTACT_CAREER_RETENTION_DRY_RUN !== "false"
  )
    throw new Error("Retention apply disabled");
  return true;
}
export function orphanId(key: string): string | undefined {
  return /^career\/cv\/([0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12})\.pdf$/.exec(
    key,
  )?.[1];
}
