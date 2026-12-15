import { DISPATCH_HORIZON_MS } from "./publication-job.js";

export const OUTBOX_LEASE_MS = 60000;
export const OUTBOX_BATCH_SIZE = 20;
export const OUTBOX_RECHECK_MS = 60000;
export function outboxAvailableAt(scheduledAt: Date, now: Date): Date {
  return new Date(Math.max(now.getTime(), scheduledAt.getTime() - DISPATCH_HORIZON_MS));
}
export function outboxRetryDelay(failures: number): number {
  return Math.min(300000, 5000 * 2 ** Math.min(6, Math.max(0, failures - 1)));
}
