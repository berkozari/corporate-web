import { randomUUID } from "node:crypto";
import express from "express";
import request from "supertest";
import { describe, expect, it, vi } from "vitest";
import { monitoringResponseSchema, type MonitoringSnapshot } from "@corporate-web/contracts";
import {
  createMonitoringRouter,
  type MonitoringRouteDependencies,
} from "../../src/routes/monitoring.routes.js";
import { createProcessMetrics } from "../../src/modules/monitoring/process-metrics.js";
import { errorMiddleware } from "../../src/middlewares/error.middleware.js";
import { requestLoggerMiddleware } from "../../src/middlewares/request-logger.middleware.js";
import { authenticationRequired } from "../../src/services/session-management.service.js";
const path = "/api/v1/admin/monitoring";
const data: MonitoringSnapshot = {
  sampledAt: "2026-12-17T00:00:00.000Z",
  api: {
    uptimeSeconds: 1,
    rssBytes: 1,
    heapUsedBytes: 1,
    responses: 0,
    clientErrors: 0,
    serverErrors: 0,
  },
  database: true,
  redis: false,
  queues: (["system", "media", "publication", "email"] as const).map((name) => ({
    name,
    counts: null,
    workers: null,
  })),
  retainedFailures: null,
};
function setup(role: "ADMIN" | "EDITOR" | "AUTHOR" = "ADMIN") {
  const actorId = randomUUID();
  const auth = {
    authenticate: vi.fn<MonitoringRouteDependencies["auth"]["authenticate"]>().mockResolvedValue({
      user: { id: actorId, role, email: "fixture@example.invalid", displayName: "Fixture" },
      claims: {
        userId: actorId,
        sessionId: randomUUID(),
        tokenId: randomUUID(),
        issuedAt: 1,
        expiresAt: 9999999999,
      },
    }),
  };
  const snapshot = vi.fn(async () => data);
  const limit = vi.fn(() => 0);
  const app = express();
  app.use(requestLoggerMiddleware);
  app.use("/api/v1", createMonitoringRouter({ auth, snapshot, limit }));
  app.use(errorMiddleware);
  return { app, auth, snapshot, limit };
}
describe("monitoring API", () => {
  it("returns a private degraded snapshot without raw details", async () => {
    const { app } = setup();
    const response = await request(app).get(path).expect(200);
    expect(response.headers["cache-control"]).toBe("private, no-store");
    expect(monitoringResponseSchema.parse(response.body).data).toEqual(data);
  });
  it("requires authentication", async () => {
    const { app, auth, snapshot } = setup();
    auth.authenticate.mockRejectedValueOnce(authenticationRequired());
    await request(app).get(path).expect(401);
    expect(snapshot).not.toHaveBeenCalled();
  });
  it.each(["EDITOR", "AUTHOR"] as const)("denies %s", async (role) => {
    const { app, snapshot, limit } = setup(role);
    await request(app).get(path).expect(403);
    expect(snapshot).not.toHaveBeenCalled();
    expect(limit).not.toHaveBeenCalled();
  });
  it("rejects query parameters and enforces limits", async () => {
    const { app, snapshot, limit } = setup();
    await request(app)
      .get(path + "?raw=true")
      .expect(400);
    limit.mockReturnValueOnce(5);
    await request(app).get(path).expect(429);
    expect(snapshot).not.toHaveBeenCalled();
  });
  it("counts only finished responses and separates errors", async () => {
    const metrics = createProcessMetrics();
    const app = express();
    app.use(metrics.middleware);
    app.get("/ok", (_req, res) => {
      res.sendStatus(200);
    });
    app.get("/bad", (_req, res) => {
      res.sendStatus(400);
    });
    app.get("/error", (_req, res) => {
      res.sendStatus(503);
    });
    for (const route of ["/ok", "/bad", "/error"]) await request(app).get(route);
    expect(metrics.snapshot()).toMatchObject({ responses: 3, clientErrors: 1, serverErrors: 1 });
  });
});
