import express from "express";
import request from "supertest";

import { describe, expect, it } from "vitest";

import {
  createReadinessService,
  type ReadinessDependencies,
} from "../../src/health/readiness.service.js";

import { createReadinessHandler } from "../../src/health/readiness.router.js";

import { errorMiddleware } from "../../src/middlewares/error.middleware.js";

const requestId = "550e8400-e29b-41d4-a716-446655440000";

function createTestApp(dependencies: ReadinessDependencies) {
  const app = express();

  app.use((_req, res, next) => {
    res.setHeader("X-Request-Id", requestId);
    next();
  });

  app.get("/ready", createReadinessHandler(createReadinessService(dependencies, 100)));

  app.use(errorMiddleware);

  return app;
}

describe("readiness endpoint", () => {
  it("returns HTTP 200 when all dependencies are ready", async () => {
    const app = createTestApp({
      database: async () => true,
      redis: async () => true,
    });

    const response = await request(app).get("/ready").expect(200);

    expect(response.body).toEqual({
      success: true,
      data: {
        status: "ready",
      },
    });

    expect(response.headers["cache-control"]).toBe("no-store");
  });

  it.each([
    [false, true],
    [true, false],
    [false, false],
  ])("returns HTTP 503 for database=%s redis=%s", async (database, redis) => {
    const app = createTestApp({
      database: async () => database,
      redis: async () => redis,
    });

    const response = await request(app).get("/ready").expect(503);

    expect(response.body).toEqual({
      success: false,
      error: {
        code: "SERVICE_UNAVAILABLE",
        message: "Service temporarily unavailable",
        requestId,
      },
    });

    expect(response.headers["cache-control"]).toBe("no-store");
  });

  it("does not disclose dependency exception details", async () => {
    const app = createTestApp({
      database: async () => {
        throw new Error("Sensitive database password");
      },
      redis: async () => true,
    });

    const response = await request(app).get("/ready").expect(503);

    expect(response.text).not.toContain("Sensitive");
  });

  it("returns HTTP 503 when a dependency times out", async () => {
    const app = createTestApp({
      database: () => new Promise<boolean>(() => {}),
      redis: async () => true,
    });

    await request(app).get("/ready").expect(503);
  });
});
