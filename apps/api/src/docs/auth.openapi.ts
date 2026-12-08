import { z } from "zod";
import { refreshPaths } from "./refresh.openapi.js";
import { sessionManagementPaths } from "./session-management.openapi.js";
import {
  csrfResponseSchema,
  loginRequestContractSchema,
  loginResponseSchema,
} from "@corporate-web/contracts";
function json(schema: object) {
  return { "application/json": { schema } };
}
function error(description: string) {
  return { description, content: json({ $ref: "#/components/schemas/ErrorResponse" }) };
}
const header = { name: "X-CSRF-Token", in: "header", required: true, schema: { type: "string" } };
function schema(value: z.ZodType) {
  const result = z.toJSONSchema(value);
  delete result.$schema;
  return result;
}
export const authPaths = {
  ...refreshPaths,
  ...sessionManagementPaths,
  "/api/v1/auth/csrf": {
    get: {
      tags: ["Authentication"],
      operationId: "getCsrfToken",
      summary: "Issue a CSRF token",
      description:
        "Send X-CSRF-Token: fetch. Include cookies. Use purpose=session to bind to a refresh credential; this does not authenticate the caller.",
      security: [],
      parameters: [
        { ...header, schema: { type: "string", const: "fetch" } },
        {
          name: "purpose",
          in: "query",
          schema: { type: "string", enum: ["login", "session"], default: "login" },
        },
      ],
      responses: {
        "200": { description: "CSRF token and cookies", content: json(schema(csrfResponseSchema)) },
        "400": error("Invalid query"),
        "401": error("Refresh credential required"),
        "403": error("CSRF request rejected"),
        "429": error("Rate limit exceeded"),
        "503": error("Rate limiter unavailable"),
        "500": error("Unexpected server error"),
      },
    },
  },
  "/api/v1/auth/login": {
    post: {
      tags: ["Authentication"],
      operationId: "login",
      summary: "Authenticate an existing user",
      description:
        "Requires a trusted Origin and pre-session CSRF cookies. Returns an access token and sets a host-only refresh cookie.",
      security: [],
      parameters: [
        header,
        { name: "Origin", in: "header", required: true, schema: { type: "string" } },
      ],
      requestBody: { required: true, content: json(schema(loginRequestContractSchema)) },
      responses: {
        "200": {
          description: "Authentication successful",
          content: json(schema(loginResponseSchema)),
        },
        "400": error("Invalid request"),
        "401": error("Invalid email or password"),
        "403": error("CSRF validation failed"),
        "413": error("Payload too large"),
        "415": error("Unsupported media type"),
        "429": error("Rate limit exceeded"),
        "503": error("Required dependency unavailable"),
        "500": error("Unexpected server error"),
      },
    },
  },
};
