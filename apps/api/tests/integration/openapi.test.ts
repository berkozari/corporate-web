import express from "express";
import helmet from "helmet";
import request from "supertest";

import { describe, expect, it } from "vitest";
import { z } from "zod";

import { createApp } from "../../src/app.js";

import { mountOpenApi } from "../../src/docs/openapi.router.js";

import {
  documentedErrorResponseSchema,
  healthResponseSchema,
  livenessResponseSchema,
} from "../../src/docs/openapi.schemas.js";

import { openApiDocument } from "../../src/docs/openapi.spec.js";

function createDocumentationApp(enabled: boolean) {
  const app = express();

  app.use(helmet());

  mountOpenApi(app, enabled);

  return app;
}

describe("OpenAPI documentation", () => {
  const docsApp = createDocumentationApp(true);

  it("serves the OpenAPI specification", async () => {
    const response = await request(docsApp).get("/openapi.json").expect(200);

    expect(response.body).toEqual(openApiDocument);
    expect(response.body.openapi).toBe("3.1.0");
  });

  it("serves Swagger UI", async () => {
    const response = await request(docsApp).get("/api-docs/").expect(200);

    expect(response.text).toContain("Corporate Web API Documentation");
  });

  it("serves Swagger UI assets locally", async () => {
    await request(docsApp).get("/api-docs/swagger-ui-bundle.js").expect(200);
  });

  it("does not allow inline scripts in Swagger UI", async () => {
    const response = await request(docsApp).get("/api-docs/").expect(200);

    const csp = response.headers["content-security-policy"];

    expect(csp).toContain("script-src 'self'");

    expect(csp).not.toMatch(/script-src[^;]*'unsafe-inline'/);
  });

  it("disables Swagger UI outside the enabled environment", async () => {
    const disabledApp = createDocumentationApp(false);

    await request(disabledApp).get("/api-docs/").expect(404);
  });

  it("disables raw specification access when disabled", async () => {
    const disabledApp = createDocumentationApp(false);

    await request(disabledApp).get("/openapi.json").expect(404);
  });

  it("defines unique operation identifiers", () => {
    const operationIds = Object.values(openApiDocument.paths).flatMap((entry) =>
      Object.values(entry).map((operation: { operationId: string }) => operation.operationId),
    );

    expect(new Set(operationIds).size).toBe(operationIds.length);
  });
});

describe("documented API response contracts", () => {
  const app = createApp();

  it("matches the actual health response", async () => {
    const response = await request(app).get("/api/v1/health").expect(200);

    healthResponseSchema.parse(response.body);

    z.uuid().parse(response.headers["x-request-id"]);

    expect(response.headers["cache-control"]).toContain("no-store");
  });

  it("matches the actual liveness response", async () => {
    const response = await request(app).get("/api/v1/health/live").expect(200);

    livenessResponseSchema.parse(response.body);

    z.uuid().parse(response.headers["x-request-id"]);
  });

  it("matches the actual API error response", async () => {
    const response = await request(app).get("/api/v1/nonexistent-openapi-test").expect(404);

    documentedErrorResponseSchema.parse(response.body);

    expect(response.body.error.requestId).toBe(response.headers["x-request-id"]);
  });

  it("supports field-level validation details", () => {
    const result = documentedErrorResponseSchema.safeParse({
      success: false,
      error: {
        code: "VALIDATION_ERROR",
        message: "Request validation failed",
        details: [
          {
            path: ["query", "limit"],
            code: "too_big",
            message: "Invalid field value",
          },
        ],
      },
    });

    expect(result.success).toBe(true);
  });
});
