import { randomUUID } from "node:crypto";
import express from "express";
import request from "supertest";
import { describe, expect, it, vi } from "vitest";
import { auditLogListResponseSchema } from "@corporate-web/contracts";
import { createAuditCapture } from "../../src/modules/audit/audit-capture.js";
import type { AuditRecord } from "../../src/modules/audit/audit-candidate.js";
import {
  createAuditLogRouter,
  type AuditRouteDependencies,
} from "../../src/routes/audit-log.routes.js";
import { createAuthenticateMiddleware } from "../../src/middlewares/authenticate.middleware.js";
import { requirePermissions } from "../../src/middlewares/authorize.middleware.js";
import { requestLoggerMiddleware } from "../../src/middlewares/request-logger.middleware.js";
import { errorMiddleware } from "../../src/middlewares/error.middleware.js";
import { authenticationRequired } from "../../src/services/session-management.service.js";
import { AppError } from "../../src/utils/app-error.js";

const base = "/api/v1/admin";
function setup(role: "ADMIN" | "EDITOR" | "AUTHOR" = "ADMIN") {
  const actorId = randomUUID();
  const write = vi.fn<(record: AuditRecord) => Promise<void>>().mockResolvedValue(undefined);
  const failure = vi.fn<(id: string, reason: "capacity" | "persistence") => void>();
  const capture = createAuditCapture(write, failure, 1);
  const auth = {
    authenticate: vi.fn<AuditRouteDependencies["auth"]["authenticate"]>().mockResolvedValue({
      user: { id: actorId, role, email: "private@example.invalid", displayName: "Private name" },
      claims: {
        userId: actorId,
        sessionId: randomUUID(),
        tokenId: randomUUID(),
        issuedAt: 1,
        expiresAt: 9999999999,
      },
    }),
  };
  const list = vi.fn<AuditRouteDependencies["list"]>().mockResolvedValue({
    items: [],
    pagination: {
      page: 1,
      limit: 20,
      total: 0,
      totalPages: 0,
      hasNextPage: false,
      hasPreviousPage: false,
    },
  });
  const limit = vi.fn<AuditRouteDependencies["limit"]>().mockResolvedValue(0);
  const app = express();
  app.use(requestLoggerMiddleware);
  app.use(base, capture.middleware);
  app.use(express.json());
  const authenticate = createAuthenticateMiddleware(auth);
  app.patch(`${base}/pages/:id`, authenticate, requirePermissions("pages:update"), (_req, res) => {
    res.status(204).end();
  });
  app.post(`${base}/failure`, authenticate, requirePermissions("pages:update"), () => {
    throw new AppError("Invalid mutation", 400, "VALIDATION_ERROR");
  });
  app.post("/api/v1/public/fixture", (_req, res) => {
    res.status(201).end();
  });
  app.use("/api/v1", createAuditLogRouter({ auth, list, limit }));
  app.use(errorMiddleware);
  return { app, actorId, capture, write, failure, auth, list, limit };
}

describe("Administrative audit capture", () => {
  it("records only allowlisted metadata after a successful response", async () => {
    const { app, actorId, capture, write } = setup();
    const id = randomUUID();
    const response = await request(app)
      .patch(`${base}/pages/${id}?secret=QUERY_SECRET`)
      .set("Authorization", "Bearer HEADER_SECRET")
      .set("Cookie", "token=COOKIE_SECRET")
      .send({ password: "BODY_SECRET", token: "TOKEN_SECRET" })
      .expect(204);
    await capture.drain();
    expect(write).toHaveBeenCalledOnce();
    expect(write).toHaveBeenCalledWith({
      actorId,
      actorRole: "ADMIN",
      permissions: ["pages:update"],
      method: "PATCH",
      routePattern: `${base}/pages/:id`,
      resourceId: id,
      requestId: response.headers["x-request-id"],
      statusCode: 204,
    });
    expect(JSON.stringify(write.mock.calls)).not.toMatch(/SECRET|private@example|Private name/);
  });
  it("does not record failed requests or public operations", async () => {
    const { app, capture, write } = setup();
    await request(app).post(`${base}/failure`).expect(400);
    await request(app).post("/api/v1/public/fixture").expect(201);
    await capture.drain();
    expect(write).not.toHaveBeenCalled();
  });
  it("does not record forbidden requests", async () => {
    const { app, capture, write } = setup("EDITOR");
    await request(app).patch(`${base}/pages/${randomUUID()}`).expect(403);
    await capture.drain();
    expect(write).not.toHaveBeenCalled();
  });
  it("reports persistence failure without changing the successful HTTP response", async () => {
    const { app, capture, write, failure } = setup();
    write.mockRejectedValueOnce(new Error("private error"));
    const response = await request(app).patch(`${base}/pages/${randomUUID()}`).expect(204);
    await capture.drain();
    expect(failure).toHaveBeenCalledWith(response.headers["x-request-id"], "persistence");
  });
  it("bounds in-flight audit writes and reports overflow", async () => {
    const { app, capture, write, failure } = setup();
    let release: () => void = () => {};
    write.mockImplementationOnce(
      () =>
        new Promise<void>((resolve) => {
          release = resolve;
        }),
    );
    try {
      await request(app).patch(`${base}/pages/${randomUUID()}`).expect(204);
      const second = await request(app).patch(`${base}/pages/${randomUUID()}`).expect(204);
      expect(write).toHaveBeenCalledOnce();
      expect(failure).toHaveBeenCalledWith(second.headers["x-request-id"], "capacity");
    } finally {
      release();
      await capture.drain();
    }
  });
});
describe("Audit log API", () => {
  const endpoint = `${base}/audit-logs`;
  it("requires authentication", async () => {
    const { app, auth, list } = setup();
    auth.authenticate.mockRejectedValueOnce(authenticationRequired());
    await request(app).get(endpoint).expect(401);
    expect(list).not.toHaveBeenCalled();
  });
  it.each(["EDITOR", "AUTHOR"] as const)("denies %s", async (role) => {
    const { app, list, limit } = setup(role);
    await request(app).get(endpoint).expect(403);
    expect(list).not.toHaveBeenCalled();
    expect(limit).not.toHaveBeenCalled();
  });
  it("returns strict paginated results with private no-store and does not log reads", async () => {
    const { app, actorId, list, capture, write } = setup();
    const result = await request(app)
      .get(endpoint)
      .query({ actorId, method: "PATCH", permission: "pages:update", page: 1 })
      .expect(200);
    expect(result.headers["cache-control"]).toBe("private, no-store");
    expect(list).toHaveBeenCalledWith({
      actorId,
      method: "PATCH",
      permission: "pages:update",
      page: 1,
      limit: 20,
    });
    auditLogListResponseSchema.parse(result.body);
    await capture.drain();
    expect(write).not.toHaveBeenCalled();
  });
  it.each([
    "limit=101",
    "page=0",
    "page=10001",
    "actorId=bad",
    "method=GET",
    "permission=bad",
    "unknown=1",
    "page=1&page=2",
  ])("rejects invalid query %s", async (query) => {
    const { app, list } = setup();
    await request(app).get(`${endpoint}?${query}`).expect(400);
    expect(list).not.toHaveBeenCalled();
  });
  it("applies the dedicated rate limit", async () => {
    const { app, limit, list } = setup();
    limit.mockResolvedValueOnce(30);
    await request(app).get(endpoint).expect(429);
    expect(list).not.toHaveBeenCalled();
  });
  it.each(["post", "patch", "put", "delete"] as const)(
    "has no %s mutation route",
    async (method) => {
      const { app, list, write } = setup();
      await request(app)[method](endpoint).expect(404);
      expect(list).not.toHaveBeenCalled();
      expect(write).not.toHaveBeenCalled();
    },
  );
});
