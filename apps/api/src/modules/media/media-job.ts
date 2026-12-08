import { z } from "zod";

export const MEDIA_QUEUE_NAME = "media-processing";
export const MEDIA_JOB_NAME = "process-image";
export const MAX_PROCESSING_ATTEMPTS = 3;
export const LEASE_MS = 5 * 60_000;
export const DISPATCH_INTERVAL_MS = 5000;
export const DISPATCH_BATCH_SIZE = 50;
export const mediaJobSchema = z.strictObject({
  assetId: z.uuidv4(),
  generation: z
    .number()
    .int()
    .min(0)
    .max(MAX_PROCESSING_ATTEMPTS - 1),
});
export type MediaJob = z.infer<typeof mediaJobSchema>;
export function mediaJobId(input: MediaJob): string {
  const job = mediaJobSchema.parse(input);
  return `media-${job.assetId}-${job.generation}`;
}
export function retryDelayMs(attempt: number): number {
  if (!Number.isInteger(attempt) || attempt < 1 || attempt >= MAX_PROCESSING_ATTEMPTS)
    throw new Error("Invalid retry attempt");
  return 5000 * 2 ** (attempt - 1);
}
export function redisConnection(url: string, worker: boolean) {
  const parsed = new URL(url);
  if (
    !["redis:", "rediss:"].includes(parsed.protocol) ||
    parsed.search ||
    parsed.hash ||
    !parsed.hostname ||
    !/^\/(\d+)?$/.test(parsed.pathname || "/")
  )
    throw new Error("Unsupported Redis URL");
  const db = Number(parsed.pathname.slice(1) || 0);
  if (!Number.isSafeInteger(db) || db < 0) throw new Error("Invalid Redis database");
  return {
    host: parsed.hostname.replace(/^\[|\]$/g, ""),
    port: Number(parsed.port || 6379),
    db,
    ...(parsed.username ? { username: decodeURIComponent(parsed.username) } : {}),
    ...(parsed.password ? { password: decodeURIComponent(parsed.password) } : {}),
    ...(parsed.protocol === "rediss:" ? { tls: {} } : {}),
    maxRetriesPerRequest: worker ? null : 1,
    ...(worker ? {} : { enableOfflineQueue: false, commandTimeout: 5000, connectTimeout: 5000 }),
  };
}
