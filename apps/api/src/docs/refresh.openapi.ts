import { z } from "zod";
import { refreshResponseSchema } from "@corporate-web/contracts";
const response = z.toJSONSchema(refreshResponseSchema);
delete response.$schema;
function error(description: string) {
  return {
    description,
    content: { "application/json": { schema: { $ref: "#/components/schemas/ErrorResponse" } } },
  };
}
export const refreshPaths = {
  "/api/v1/auth/refresh": {
    post: {
      tags: ["Authentication"],
      operationId: "refreshAccessToken",
      summary: "Rotate the refresh credential",
      description:
        "Requires a trusted Origin, the refresh cookie and matching session-bound CSRF cookie and header. No request body is required. Returns a new access token and rotates both refresh and CSRF credentials. Consumed token replay revokes the affected session.",
      security: [],
      parameters: [
        { name: "X-CSRF-Token", in: "header", required: true, schema: { type: "string" } },
      ],
      responses: {
        "200": {
          description: "Credentials rotated",
          content: { "application/json": { schema: response } },
        },
        "401": error("Authentication required"),
        "403": error("CSRF validation failed"),
        "429": error("Rate limit exceeded"),
        "503": error("Required dependency unavailable"),
        "500": error("Unexpected server error"),
      },
    },
  },
};
