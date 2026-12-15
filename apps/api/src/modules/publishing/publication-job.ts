import { publicationJobSchema, type PublicationJob } from "@corporate-web/contracts";
export const PUBLICATION_QUEUE = "page-publication";
export const PUBLICATION_JOB = "publish-revision";
export const DISPATCH_INTERVAL_MS = 5000;
export const DISPATCH_BATCH_SIZE = 50;
export const DISPATCH_HORIZON_MS = 24 * 60 * 60 * 1000;
export const MAX_SCHEDULE_AHEAD_MS = 365 * 24 * 60 * 60 * 1000;
export const MIN_SCHEDULE_AHEAD_MS = 1000;

export function publicationJobId(input: PublicationJob): string {
  const { revisionId, expectedVersion } = publicationJobSchema.parse(input);
  return `publication-${revisionId}-${expectedVersion}`;
}
export function validScheduleTime(scheduledAt: Date, now: Date): boolean {
  const delta = scheduledAt.getTime() - now.getTime();
  return Number.isFinite(delta) && delta >= MIN_SCHEDULE_AHEAD_MS && delta <= MAX_SCHEDULE_AHEAD_MS;
}
export function publicationDelay(scheduledAt: Date, now: Date): number {
  return Math.max(0, scheduledAt.getTime() - now.getTime());
}
