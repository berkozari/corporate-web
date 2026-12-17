import { z } from "zod";
import { analyticsIngestSchema } from "@corporate-web/contracts";
const schema = z.toJSONSchema(analyticsIngestSchema);
delete schema.$schema;
export const analyticsPaths = {
  "/api/v1/public/analytics/events": {
    post: {
      tags: ["Analytics"],
      operationId: "collectAnalyticsEvent",
      summary: "Collect optional consent-gated analytics",
      description:
        "Strict bounded event metadata and current consent record. Duplicate event UUID is ignored. Client telemetry is not authoritative. No raw referrer or visitor identity is persisted.",
      security: [],
      requestBody: { required: true, content: { "application/json": { schema } } },
      responses: {
        "204": { description: "Accepted or duplicate" },
        ...Object.fromEntries(
          [400, 403, 404, 413, 415, 429, 500, 503].map((code) => [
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
