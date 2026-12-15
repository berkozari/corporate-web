import { describe, expect, it } from "vitest";
import { publicationJobSchema, revisionScheduleSchema } from "@corporate-web/contracts";
import {
  MAX_SCHEDULE_AHEAD_MS,
  publicationDelay,
  publicationJobId,
  validScheduleTime,
} from "../../src/modules/publishing/publication-job.js";
const now = new Date("2026-12-15T10:00:00.000Z");
const job = {
  pageId: "550e8400-e29b-41d4-a716-446655440000",
  revisionId: "550e8400-e29b-41d4-a716-446655440001",
  expectedVersion: 3,
};
describe("scheduled publication policy", () => {
  it("accepts explicit UTC and offsets", () => {
    for (const scheduledAt of ["2026-12-15T11:00:00Z", "2026-12-15T14:00:00+03:00"]) {
      expect(
        new Date(
          revisionScheduleSchema.parse({
            revisionId: job.revisionId,
            expectedVersion: 3,
            scheduledAt,
          }).scheduledAt,
        ).toISOString(),
      ).toBe("2026-12-15T11:00:00.000Z");
    }
  });
  it("rejects local time without offset and extra properties", () => {
    expect(
      revisionScheduleSchema.safeParse({
        revisionId: job.revisionId,
        expectedVersion: 3,
        scheduledAt: "2026-12-15T11:00:00",
      }).success,
    ).toBe(false);
    expect(publicationJobSchema.safeParse({ ...job, actorId: job.pageId }).success).toBe(false);
  });
  it("rejects past and too-near timestamps", () => {
    for (const ms of [-1, 0, 999])
      expect(validScheduleTime(new Date(now.getTime() + ms), now)).toBe(false);
  });
  it("enforces scheduling horizon", () => {
    expect(validScheduleTime(new Date(now.getTime() + 1000), now)).toBe(true);
    expect(validScheduleTime(new Date(now.getTime() + MAX_SCHEDULE_AHEAD_MS), now)).toBe(true);
    expect(validScheduleTime(new Date(now.getTime() + MAX_SCHEDULE_AHEAD_MS + 1), now)).toBe(false);
  });
  it("computes nonnegative delay", () => {
    expect(publicationDelay(new Date(now.getTime() + 5000), now)).toBe(5000);
    expect(publicationDelay(new Date(now.getTime() - 5000), now)).toBe(0);
  });
  it("uses a generation-specific deterministic job id without colon", () => {
    expect(publicationJobId(job)).toBe(`publication-${job.revisionId}-3`);
    expect(publicationJobId({ ...job, expectedVersion: 4 })).not.toBe(publicationJobId(job));
  });
});
