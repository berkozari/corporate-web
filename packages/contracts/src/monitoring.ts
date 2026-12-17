import { z } from "zod";
import { createApiSuccessSchema } from "./common/api-response.js";
const count = z.number().int().nonnegative();
export const monitoringQueueSchema = z.strictObject({
  name: z.enum(["system", "media", "publication", "email"]),
  counts: z
    .strictObject({
      waiting: count,
      active: count,
      delayed: count,
      failed: count,
      completed: count,
      prioritized: count,
      waitingChildren: count,
    })
    .nullable(),
  workers: count.nullable(),
});
export const monitoringSnapshotSchema = z.strictObject({
  sampledAt: z.iso.datetime(),
  api: z.strictObject({
    uptimeSeconds: count,
    rssBytes: count,
    heapUsedBytes: count,
    responses: count,
    clientErrors: count,
    serverErrors: count,
  }),
  database: z.boolean(),
  redis: z.boolean(),
  queues: z.array(monitoringQueueSchema).length(4),
  retainedFailures: z
    .strictObject({
      mediaFailed: count,
      emailFailed: count,
      emailUncertain: count,
      publicationBlocked: count,
    })
    .nullable(),
});
export type MonitoringQueue = z.infer<typeof monitoringQueueSchema>;
export type MonitoringSnapshot = z.infer<typeof monitoringSnapshotSchema>;
export const monitoringResponseSchema = createApiSuccessSchema(monitoringSnapshotSchema);
