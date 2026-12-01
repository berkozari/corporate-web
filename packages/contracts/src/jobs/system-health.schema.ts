import { z } from "zod";

import { JOB_SCHEMA_VERSION, SYSTEM_HEALTH_JOB_NAME } from "./job.constants.js";

export const systemHealthJobSchema = z.strictObject({
  schemaVersion: z.literal(JOB_SCHEMA_VERSION),

  type: z.literal(SYSTEM_HEALTH_JOB_NAME),

  correlationId: z.uuid(),

  createdAt: z.iso.datetime(),

  payload: z.strictObject({
    message: z.string().trim().min(1).max(200),
  }),
});

export const systemHealthResultSchema = z.strictObject({
  status: z.literal("ok"),

  correlationId: z.uuid(),

  processedAt: z.iso.datetime(),
});

export type SystemHealthJob = z.infer<typeof systemHealthJobSchema>;

export type SystemHealthResult = z.infer<typeof systemHealthResultSchema>;
