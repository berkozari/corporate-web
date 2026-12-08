import { z } from "zod";
import { currentUserResponseSchema, authSessionListResponseSchema } from "@corporate-web/contracts";
function schema(input: z.ZodType) {
  const result = z.toJSONSchema(input);
  delete result.$schema;
  return result;
}
function ok(input: z.ZodType) {
  return { description: "Success", content: { "application/json": { schema: schema(input) } } };
}
function error(description: string) {
  return {
    description,
    content: { "application/json": { schema: { $ref: "#/components/schemas/ErrorResponse" } } },
  };
}
const bearer = [{ BearerAuth: [] }];
const csrf = { name: "X-CSRF-Token", in: "header", required: true, schema: { type: "string" } };
const denied = {
  "401": error("Authentication required"),
  "500": error("Unexpected server error"),
  "503": error("Required dependency unavailable"),
};
const mutationErrors = { ...denied, "429": error("Rate limit exceeded") };
const noContent = { description: "Session revocation completed" };
export const sessionManagementPaths = {
  "/api/v1/users/me": {
    get: {
      tags: ["Authentication"],
      operationId: "getCurrentUser",
      summary: "Get current user",
      security: bearer,
      responses: { "200": ok(currentUserResponseSchema), ...denied },
    },
  },
  "/api/v1/auth/sessions": {
    get: {
      tags: ["Authentication"],
      operationId: "listActiveSessions",
      summary: "List own active sessions",
      security: bearer,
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
      ],
      responses: {
        "200": ok(authSessionListResponseSchema),
        "400": error("Invalid pagination"),
        ...denied,
      },
    },
  },
  "/api/v1/auth/logout": {
    post: {
      tags: ["Authentication"],
      operationId: "logoutCurrentSession",
      summary: "Revoke the cookie session",
      description:
        "Requires trusted Origin, refresh cookie and session-bound CSRF header and cookie. Clears browser credentials after commit.",
      security: [{ RefreshCookie: [] }],
      parameters: [csrf],
      responses: { "204": noContent, ...mutationErrors, "403": error("CSRF validation failed") },
    },
  },
  "/api/v1/auth/logout-all": {
    post: {
      tags: ["Authentication"],
      operationId: "logoutAllSessions",
      summary: "Revoke all own sessions",
      description:
        "Requires bearer access token, matching current refresh cookie, trusted Origin and session CSRF.",
      security: [{ BearerAuth: [], RefreshCookie: [] }],
      parameters: [csrf],
      responses: { "204": noContent, ...mutationErrors, "403": error("CSRF validation failed") },
    },
  },
  "/api/v1/auth/sessions/{id}": {
    delete: {
      tags: ["Authentication"],
      operationId: "revokeOwnedSession",
      summary: "Revoke one own active session",
      security: bearer,
      parameters: [
        { name: "id", in: "path", required: true, schema: { type: "string", format: "uuid" } },
      ],
      responses: {
        "204": noContent,
        ...mutationErrors,
        "400": error("Invalid session identifier"),
        "404": error("Active owned session not found"),
      },
    },
  },
};
