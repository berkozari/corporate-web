import { z } from "zod";
import {
  replaceSiteConfigurationSchema,
  siteConfigurationResponseSchema,
} from "@corporate-web/contracts";
function json(schema: z.ZodType, io: "input" | "output" = "output") {
  const value = z.toJSONSchema(schema, { io });
  delete value.$schema;
  return { "application/json": { schema: value } };
}
const errors = Object.fromEntries(
  [400, 401, 403, 404, 409, 413, 415, 429, 500, 503].map((status) => [
    String(status),
    {
      description: `HTTP ${status}`,
      content: { "application/json": { schema: { $ref: "#/components/schemas/ErrorResponse" } } },
    },
  ]),
);
const common = {
  tags: ["Site Configuration"],
  security: [{ BearerAuth: [] }],
  description:
    "ADMIN only. Configuration is private; updates atomically replace media references and check the expected version.",
  responses: {
    "200": {
      description: "Site configuration state",
      headers: { "Cache-Control": { schema: { type: "string", const: "private, no-store" } } },
      content: json(siteConfigurationResponseSchema),
    },
    ...errors,
  },
};
export const siteConfigurationPaths = {
  "/api/v1/admin/site-configuration": {
    get: { ...common, operationId: "getSiteConfiguration", summary: "Read site configuration" },
    put: {
      ...common,
      operationId: "replaceSiteConfiguration",
      summary: "Replace site configuration",
      requestBody: { required: true, content: json(replaceSiteConfigurationSchema, "input") },
    },
  },
};
