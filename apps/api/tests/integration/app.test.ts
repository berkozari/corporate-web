import request from "supertest";

import { describe, expect, it } from "vitest";

import { createApp } from "../../src/app.js";
import { env } from "../../src/config/env.js";

import { healthResponseSchema, apiErrorResponseSchema } from "@corporate-web/contracts";

const app = createApp();

describe("API application", () => {
  it("returns application health", async () => {
    const response = await request(app).get("/api/v1/health").expect(200);

    expect(response.body).toMatchObject({
      success: true,
      data: {
        status: "ok",
        service: "corporate-web-api",
        version: "v1",
      },
    });
  });

  it("returns liveness information", async () => {
    await request(app).get("/api/v1/health/live").expect(200);
  });

  it("generates a request ID", async () => {
    const response = await request(app).get("/api/v1/health").expect(200);

    expect(response.headers["x-request-id"]).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i,
    );
  });

  it("includes security headers", async () => {
    const response = await request(app).get("/api/v1/health").expect(200);

    expect(response.headers["x-content-type-options"]).toBe("nosniff");

    expect(response.headers["x-powered-by"]).toBeUndefined();
  });

  it("allows configured origins", async () => {
    const origin = env.CORS_ORIGINS[0]!;

    const response = await request(app).get("/api/v1/health").set("Origin", origin).expect(200);

    expect(response.headers["access-control-allow-origin"]).toBe(origin);
  });

  it("does not allow an unconfigured origin", async () => {
    const response = await request(app)
      .get("/api/v1/health")
      .set("Origin", "https://untrusted.example")
      .expect(200);

    expect(response.headers["access-control-allow-origin"]).toBeUndefined();
  });

  it("returns a standardized 404 response", async () => {
    const response = await request(app).get("/api/v1/unknown").expect(404);

    expect(response.body).toMatchObject({
      success: false,
      error: {
        code: "RESOURCE_NOT_FOUND",
        message: "The requested resource was not found",
      },
    });

    expect(response.body.error.requestId).toBe(response.headers["x-request-id"]);
  });

  it("rejects malformed JSON", async () => {
    const response = await request(app)
      .post("/api/v1/unknown")
      .set("Content-Type", "application/json")
      .send('{"invalid":}')
      .expect(400);

    expect(response.body).toMatchObject({
      success: false,
      error: {
        code: "INVALID_JSON",
      },
    });
  });

  it("prevents health response caching", async () => {
    const response = await request(app).get("/api/v1/health").expect(200);

    expect(response.headers["cache-control"]).toBe("no-store");
  });

  it("matches the shared health response contract", async () => {
    const response = await request(app).get("/api/v1/health").expect(200);

    expect(healthResponseSchema.safeParse(response.body).success).toBe(true);
  });

  it("matches the shared error response contract", async () => {
    const response = await request(app).get("/api/v1/unknown").expect(404);

    expect(apiErrorResponseSchema.safeParse(response.body).success).toBe(true);
  });
});
