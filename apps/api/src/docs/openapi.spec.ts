import { revisionPaths } from "./revision.openapi.js";
import { publicPagePaths } from "./public-page.openapi.js";
import { blockPaths } from "./block.openapi.js";
import { openApiSchemas } from "./openapi.schemas.js";
import { authPaths } from "./auth.openapi.js";
import { systemSettingPaths } from "./system-setting.openapi.js";
import { mediaPaths } from "./media.openapi.js";
import { pagePaths } from "./page.openapi.js";

const requestIdHeader = {
  $ref: "#/components/headers/RequestId",
};

const cacheControlHeader = {
  $ref: "#/components/headers/CacheControl",
};

function healthResponse(schemaName: string) {
  return {
    description: "The API process is running",
    headers: {
      "X-Request-Id": requestIdHeader,
      "Cache-Control": cacheControlHeader,
    },
    content: {
      "application/json": {
        schema: {
          $ref: `#/components/schemas/${schemaName}`,
        },
      },
    },
  };
}

export const openApiDocument = {
  openapi: "3.1.0",

  info: {
    title: "Corporate Web API",
    version: "0.1.0",
    description: "REST API for the corporate website and headless CMS.",
  },

  servers: [
    {
      url: "/",
      description: "Current API origin",
    },
  ],

  tags: [
    { name: "Pages", description: "Administrator-only CMS page operations" },
    { name: "Media", description: "Administrator-only media operations" },
    { name: "System Settings", description: "Administrator-only system settings" },
    { name: "Authentication", description: "CMS authentication endpoints" },
    {
      name: "Health",
      description: "API process health endpoints",
    },
  ],

  paths: {
    ...authPaths,
    ...systemSettingPaths,
    ...mediaPaths,
    ...pagePaths,
    ...revisionPaths,
    ...blockPaths,
    ...publicPagePaths,
    "/api/v1/health": {
      get: {
        tags: ["Health"],
        operationId: "getHealth",
        summary: "Get API health information",
        security: [],
        responses: {
          "200": healthResponse("HealthResponse"),
          "500": {
            $ref: "#/components/responses/InternalServerError",
          },
        },
      },
    },

    "/api/v1/health/ready": {
      get: {
        tags: ["Health"],
        operationId: "getReadiness",
        summary: "Check API dependency readiness",
        security: [],
        responses: {
          "200": {
            ...healthResponse("ReadinessResponse"),
            description: "Required dependencies are ready",
          },
          "503": {
            description: "Required dependency unavailable",
            headers: {
              "X-Request-Id": requestIdHeader,
              "Cache-Control": cacheControlHeader,
            },
            content: {
              "application/json": {
                schema: {
                  $ref: "#/components/schemas/ErrorResponse",
                },
              },
            },
          },
        },
      },
    },

    "/api/v1/health/live": {
      get: {
        tags: ["Health"],
        operationId: "getLiveness",
        summary: "Check API process liveness",
        security: [],
        responses: {
          "200": healthResponse("LivenessResponse"),
          "500": {
            $ref: "#/components/responses/InternalServerError",
          },
        },
      },
    },
  },

  components: {
    securitySchemes: {
      BearerAuth: { type: "http", scheme: "bearer", bearerFormat: "JWT" },
      RefreshCookie: { type: "apiKey", in: "cookie", name: "corporate_web_refresh" },
    },
    schemas: openApiSchemas,

    headers: {
      RequestId: {
        description: "Request correlation identifier",
        schema: {
          type: "string",
          format: "uuid",
        },
      },

      CacheControl: {
        description: "Health responses are not cached",
        schema: {
          type: "string",
          example: "no-store",
        },
      },
    },

    responses: {
      InternalServerError: {
        description: "Unexpected server error",
        headers: {
          "X-Request-Id": requestIdHeader,
        },
        content: {
          "application/json": {
            schema: {
              $ref: "#/components/schemas/ErrorResponse",
            },
          },
        },
      },

      ValidationError: {
        description: "Request validation failed",
        headers: {
          "X-Request-Id": requestIdHeader,
        },
        content: {
          "application/json": {
            schema: {
              $ref: "#/components/schemas/ErrorResponse",
            },
          },
        },
      },
    },
  },
};
