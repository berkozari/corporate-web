import { z } from "zod";

import { createApiSuccessSchema } from "../common/api-response.js";

export const healthDataSchema = z.strictObject({
  status: z.literal("ok"),
  service: z.string().min(1),
  version: z.string().min(1),
  timestamp: z.iso.datetime(),
  uptime: z.number().int().nonnegative(),
});

export const healthResponseSchema = createApiSuccessSchema(healthDataSchema);

export type HealthData = z.infer<typeof healthDataSchema>;

export type HealthResponse = z.infer<typeof healthResponseSchema>;
