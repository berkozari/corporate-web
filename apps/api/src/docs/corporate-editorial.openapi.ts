import { z } from "zod";
import {
  corporateEditorialBatchSchema,
  corporateEditorialBatchResponseSchema,
  corporateEditorialKinds,
} from "@corporate-web/contracts";
const tags = {
  services: "Services",
  projects: "Projects",
  "case-studies": "Case Studies",
  "team-members": "Team Members",
  faqs: "FAQs",
  testimonials: "Testimonials",
  clients: "Clients",
};
function json(input: z.ZodType, io: "input" | "output" = "output") {
  const schema = z.toJSONSchema(input, { io });
  delete schema.$schema;
  return { "application/json": { schema } };
}
function error(description: string) {
  return {
    description,
    content: { "application/json": { schema: { $ref: "#/components/schemas/ErrorResponse" } } },
  };
}
export const corporateEditorialPaths = Object.fromEntries(
  corporateEditorialKinds.map((kind) => [
    `/api/v1/admin/${kind}/editorial-batch`,
    {
      patch: {
        tags: [tags[kind]],
        operationId: `updateEditorialBatch-${kind}`,
        summary: "Atomically update selected editorial records",
        description: `Requires ${kind}:update. Each item supplies its expected and next editorial state. Duplicate IDs and no-op items are rejected. All items commit together; missing or stale items abort the entire batch. Equal positions are allowed; ordering uses position and ID. Does not publish content.`,
        security: [{ BearerAuth: [] }],
        requestBody: { required: true, content: json(corporateEditorialBatchSchema, "input") },
        responses: {
          "200": {
            description: "All editorial changes saved",
            content: json(corporateEditorialBatchResponseSchema),
          },
          "400": error("Invalid batch"),
          "401": error("Authentication required"),
          "403": error("Insufficient permissions"),
          "404": error("Missing record"),
          "409": error("Stale editorial state"),
          "413": error("Payload too large"),
          "429": error("Rate limit exceeded"),
          "500": error("Unexpected server error"),
          "503": error("Dependency unavailable"),
        },
      },
    },
  ]),
);
