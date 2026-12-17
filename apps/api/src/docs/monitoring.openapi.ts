import { z } from "zod";
import { monitoringResponseSchema } from "@corporate-web/contracts";
const schema = z.toJSONSchema(monitoringResponseSchema);
delete schema.$schema;
export const monitoringPaths = {
  "/api/v1/admin/monitoring": {
    get: {
      tags: ["Monitoring"],
      operationId: "getMonitoringSnapshot",
      summary: "Read bounded system monitoring snapshot",
      description:
        "ADMIN only. Process-local API counters; queue counts and worker connections are current observations, not historical health. Null means unavailable. No job payloads or exception details.",
      security: [{ BearerAuth: [] }],
      responses: {
        "200": {
          description: "Snapshot (may be degraded)",
          content: { "application/json": { schema } },
        },
        ...Object.fromEntries(
          [400, 401, 403, 429, 500, 503].map((code) => [
            String(code),
            {
              description: `HTTP ${code}`,
              content: {
                "application/json": { schema: { $ref: "#/components/schemas/ErrorResponse" } },
              },
            },
          ]),
        ),
      },
    },
  },
};
