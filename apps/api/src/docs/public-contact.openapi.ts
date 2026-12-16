import { z } from "zod";
import {
  publicContactSubmissionSchema,
  contactSubmissionResponseSchema,
} from "@corporate-web/contracts";

function json(input: z.ZodType, io: "input" | "output" = "output") {
  const schema = z.toJSONSchema(input, { io });
  delete schema.$schema;
  return { "application/json": { schema } };
}

const errors = Object.fromEntries(
  [400, 403, 409, 413, 415, 429, 500, 503].map((status) => [
    String(status),
    {
      description: `HTTP ${status}`,
      content: { "application/json": { schema: { $ref: "#/components/schemas/ErrorResponse" } } },
      ...(status === 429 || status === 409
        ? {
            headers: {
              "Retry-After": {
                schema: { type: "integer" },
                description: "Seconds before retry, when applicable",
              },
            },
          }
        : {}),
    },
  ]),
);

export const publicContactPaths = {
  "/api/v1/public/contact": {
    post: {
      tags: ["Public Contact"],
      operationId: "submitPublicContact",
      summary: "Submit a private contact inquiry",
      description:
        "Accepts uncompressed UTF-8 JSON only (64 KiB). Requires the configured current privacy notice version and acknowledgment. The server records the acknowledgment time. Returns no submission ID or personal data. Optional website honeypot must be empty. Limited to 20 attempts per IP per 15 minutes, 5 eligible submissions per normalized email per 15 minutes, and 300 site-wide per 15 minutes. Repeated normalized content is rejected for 10 minutes (409 with Retry-After); reservation remains after an uncertain write. No cookies or authentication required. No email is sent by this operation.",
      security: [],
      requestBody: { required: true, content: json(publicContactSubmissionSchema, "input") },
      responses: {
        "201": {
          description: "Inquiry stored",
          headers: { "Cache-Control": { schema: { type: "string", const: "no-store" } } },
          content: json(contactSubmissionResponseSchema),
        },
        ...errors,
      },
    },
  },
};
