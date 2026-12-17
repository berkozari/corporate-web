import { z } from "zod";
import { analyticsReportResponseSchema } from "@corporate-web/contracts";
const schema = z.toJSONSchema(analyticsReportResponseSchema);
delete schema.$schema;
export const analyticsReportPaths = {
  "/api/v1/admin/analytics/report": {
    get: {
      tags: ["Analytics"],
      operationId: "getAnalyticsReport",
      summary: "Read aggregated analytics and retained submission counts",
      description:
        "ADMIN only. Inclusive UTC dates, at most 90 days. Counts of retained operational records are separate from optional client telemetry.",
      security: [{ BearerAuth: [] }],
      parameters: [
        { name: "from", in: "query", required: true, schema: { type: "string", format: "date" } },
        { name: "to", in: "query", required: true, schema: { type: "string", format: "date" } },
        { name: "locale", in: "query", schema: { type: "string", enum: ["en", "tr"] } },
      ],
      responses: {
        "200": { description: "Aggregate report", content: { "application/json": { schema } } },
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
