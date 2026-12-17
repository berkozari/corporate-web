import { z } from "zod";
import { auditLogListResponseSchema } from "@corporate-web/contracts";
const schema = z.toJSONSchema(auditLogListResponseSchema);
delete schema.$schema;
export const auditLogPaths = {
  "/api/v1/admin/audit-logs": {
    get: {
      tags: ["Audit Logs"],
      operationId: "listAuditLogs",
      summary: "List administrative mutation evidence",
      description:
        "ADMIN only. Best-effort records of successful authorized administrative HTTP mutations. No raw request payloads.",
      security: [{ BearerAuth: [] }],
      parameters: [
        {
          name: "page",
          in: "query",
          schema: { type: "integer", minimum: 1, maximum: 10000, default: 1 },
        },
        {
          name: "limit",
          in: "query",
          schema: { type: "integer", minimum: 1, maximum: 100, default: 20 },
        },
        ...["actorId", "requestId"].map((name) => ({
          name,
          in: "query",
          schema: { type: "string", format: "uuid" },
        })),
        {
          name: "method",
          in: "query",
          schema: { type: "string", enum: ["POST", "PUT", "PATCH", "DELETE"] },
        },
        {
          name: "permission",
          in: "query",
          schema: { type: "string", maxLength: 80, pattern: "^[a-z][a-z-]*:[a-z][a-z-]*$" },
        },
      ],
      responses: {
        "200": {
          description: "Paginated audit evidence",
          headers: { "Cache-Control": { schema: { type: "string", const: "private, no-store" } } },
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
