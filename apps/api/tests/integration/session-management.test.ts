import { randomUUID } from "node:crypto";
import express from "express";
import cookieParser from "cookie-parser";
import request from "supertest";
import { describe, expect, it, vi } from "vitest";
import { currentUserResponseSchema, authSessionListResponseSchema } from "@corporate-web/contracts";
import {
  createSessionManagementRouter,
  type SessionRouteDependencies,
} from "../../src/routes/session-management.routes.js";
import { authenticationRequired } from "../../src/services/session-management.service.js";
import { errorMiddleware } from "../../src/middlewares/error.middleware.js";
import { authConfig } from "../../src/config/auth.js";
import { env } from "../../src/config/env.js";
import { createCsrfToken, csrfCookieName } from "../../src/lib/csrf.js";
import { generateRefreshToken } from "../../src/lib/refresh-token.js";
import { AppError } from "../../src/utils/app-error.js";
const origin = env.CORS_ORIGINS[0] ?? "http://localhost:5173";
function setup() {
  const user = {
    id: randomUUID(),
    email: "user@example.invalid",
    displayName: "Test User",
    role: "AUTHOR" as const,
  };
  const context = {
    user,
    claims: {
      userId: user.id,
      sessionId: randomUUID(),
      tokenId: randomUUID(),
      issuedAt: 1,
      expiresAt: 9999999999,
    },
  };
  const credential = generateRefreshToken();
  const csrf = createCsrfToken(`session:${credential.tokenHash}`, 900);
  const service = {
    authenticate: vi
      .fn<SessionRouteDependencies["service"]["authenticate"]>()
      .mockResolvedValue(context),
    list: vi.fn<SessionRouteDependencies["service"]["list"]>().mockResolvedValue({
      items: [],
      pagination: {
        page: 1,
        limit: 20,
        total: 0,
        totalPages: 0,
        hasNextPage: false,
        hasPreviousPage: false,
      },
    }),
    logout: vi.fn<SessionRouteDependencies["service"]["logout"]>().mockResolvedValue(undefined),
    logoutAll: vi
      .fn<SessionRouteDependencies["service"]["logoutAll"]>()
      .mockResolvedValue(undefined),
    revoke: vi.fn<SessionRouteDependencies["service"]["revoke"]>().mockResolvedValue(undefined),
  };
  const limit = vi.fn<SessionRouteDependencies["limit"]>().mockResolvedValue(0);
  const app = express();
  app.use(cookieParser());
  app.use("/api/v1", createSessionManagementRouter({ service, limit }));
  app.use(errorMiddleware);
  function post(endpoint: string, csrfHeader = true) {
    const req = request(app)
      .post(`/api/v1/auth/${endpoint}`)
      .set("Origin", origin)
      .set(
        "Cookie",
        `${authConfig.refreshCookieName}=${credential.token}; ${csrfCookieName}=${csrf}`,
      );
    return csrfHeader ? req.set("X-CSRF-Token", csrf) : req;
  }
  return { app, service, limit, context, post, credential };
}
describe("Session HTTP security", () => {
  it("returns only current safe user data with no-store", async () => {
    const { app, context, service } = setup();
    const res = await request(app)
      .get("/api/v1/users/me")
      .set("Authorization", "Bearer fixture")
      .expect(200);
    expect(currentUserResponseSchema.parse(res.body).data).toEqual(context.user);
    expect(res.headers["cache-control"]).toBe("no-store");
    expect(service.authenticate).toHaveBeenCalledWith("Bearer fixture");
  });
  it("rejects unauthenticated protected requests", async () => {
    const { app, service } = setup();
    service.authenticate.mockRejectedValue(authenticationRequired());
    await request(app).get("/api/v1/users/me").expect(401);
  });
  it("returns paginated active sessions", async () => {
    const { app, service, context } = setup();
    const res = await request(app).get("/api/v1/auth/sessions").expect(200);
    expect(authSessionListResponseSchema.parse(res.body).data).toEqual([]);
    expect(service.list).toHaveBeenCalledWith(context, { page: 1, limit: 20 });
  });
  it("rejects invalid pagination", async () => {
    const { app, service } = setup();
    await request(app).get("/api/v1/auth/sessions?limit=101").expect(400);
    expect(service.list).not.toHaveBeenCalled();
  });
  it("requires logout CSRF", async () => {
    const { post, service } = setup();
    await post("logout", false).expect(403);
    expect(service.logout).not.toHaveBeenCalled();
  });
  it("requires trusted origin", async () => {
    const { post, service } = setup();
    await post("logout").set("Origin", "https://untrusted.invalid").expect(403);
    expect(service.logout).not.toHaveBeenCalled();
  });
  it("clears refresh and CSRF cookies after logout", async () => {
    const { post, service, credential } = setup();
    const res = await post("logout").expect(204);
    expect(service.logout).toHaveBeenCalledWith(credential.token);
    expect(res.headers["set-cookie"]).toEqual(
      expect.arrayContaining([
        expect.stringContaining(`${authConfig.refreshCookieName}=`),
        expect.stringContaining(`${csrfCookieName}=`),
      ]),
    );
    expect(res.text).toBe("");
  });
  it("requires bearer authentication for logout-all", async () => {
    const { post, service } = setup();
    service.authenticate.mockRejectedValue(authenticationRequired());
    await post("logout-all").expect(401);
    expect(service.logoutAll).not.toHaveBeenCalled();
  });
  it("passes both bearer context and refresh token to logout-all", async () => {
    const { post, service, context, credential } = setup();
    await post("logout-all").set("Authorization", "Bearer fixture").expect(204);
    expect(service.logoutAll).toHaveBeenCalledWith(context, credential.token);
  });
  it("fails closed on rate limiter failure", async () => {
    const { post, service, limit } = setup();
    limit.mockRejectedValue(
      new AppError("Service temporarily unavailable", 503, "SERVICE_UNAVAILABLE"),
    );
    await post("logout").expect(503);
    expect(service.logout).not.toHaveBeenCalled();
  });
  it("returns Retry-After when rate limited", async () => {
    const { post, service, limit } = setup();
    limit.mockResolvedValue(45);
    const res = await post("logout").expect(429);
    expect(res.headers["retry-after"]).toBe("45");
    expect(service.logout).not.toHaveBeenCalled();
  });
  it("validates revocation identifiers", async () => {
    const { app, service } = setup();
    await request(app).delete("/api/v1/auth/sessions/invalid").expect(400);
    expect(service.revoke).not.toHaveBeenCalled();
  });
  it("does not alter ambient cookies on bearer-only revocation", async () => {
    const { app, service, context } = setup();
    const id = randomUUID();
    const res = await request(app).delete(`/api/v1/auth/sessions/${id}`).expect(204);
    expect(service.revoke).toHaveBeenCalledWith(context, id);
    expect(res.headers["set-cookie"]).toBeUndefined();
  });
});
