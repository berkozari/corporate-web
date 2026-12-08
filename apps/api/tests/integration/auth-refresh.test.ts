import { randomUUID } from "node:crypto";
import express from "express";
import cookieParser from "cookie-parser";
import request from "supertest";
import { describe, expect, it, vi } from "vitest";
import { refreshResponseSchema } from "@corporate-web/contracts";
import { env } from "../../src/config/env.js";
import { authConfig } from "../../src/config/auth.js";
import { createCsrfToken, csrfCookieName } from "../../src/lib/csrf.js";
import { generateRefreshToken, getSessionExpiresAt } from "../../src/lib/refresh-token.js";
import { createRefreshRouter } from "../../src/routes/refresh.routes.js";
import { errorMiddleware } from "../../src/middlewares/error.middleware.js";
import { AppError } from "../../src/utils/app-error.js";
import type { RefreshService } from "../../src/services/refresh.service.js";
const origin = env.CORS_ORIGINS[0] ?? "http://localhost:5173";
function setup() {
  const current = generateRefreshToken();
  const next = generateRefreshToken();
  const csrf = createCsrfToken(`session:${current.tokenHash}`, 900);
  const cookie = `${authConfig.refreshCookieName}=${current.token}; ${csrfCookieName}=${csrf}`;
  const refresh = vi.fn<RefreshService["refresh"]>().mockResolvedValue({
    user: {
      id: randomUUID(),
      email: "refresh@example.invalid",
      displayName: "Test User",
      role: "AUTHOR",
    },
    accessToken: "fixture-access-token",
    expiresIn: 900,
    refreshToken: next.token,
    sessionExpiresAt: getSessionExpiresAt(),
  });
  const limit = vi.fn<(ip: string) => Promise<number>>().mockResolvedValue(0);
  const app = express();
  app.use(cookieParser());
  app.use("/api/v1/auth", createRefreshRouter({ service: { refresh }, limit }));
  app.use(errorMiddleware);
  const post = () => request(app).post("/api/v1/auth/refresh");
  const valid = () => post().set("Origin", origin).set("Cookie", cookie).set("X-CSRF-Token", csrf);
  return { post, valid, cookie, csrf, refresh, limit, current, next };
}
describe("Refresh HTTP security", () => {
  it("returns new credentials without exposing refresh token in the body", async () => {
    const { valid, current, next, csrf, refresh } = setup();
    const res = await valid().expect(200);
    const data = refreshResponseSchema.parse(res.body).data;
    expect(data.csrfToken).not.toBe(csrf);
    expect(res.text).not.toContain(next.token);
    expect(res.headers["cache-control"]).toBe("no-store");
    expect(res.headers["set-cookie"]).toEqual(
      expect.arrayContaining([
        expect.stringContaining(`${authConfig.refreshCookieName}=${next.token};`),
      ]),
    );
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(refresh).toHaveBeenCalledWith(current.token);
  });
  it("requires a trusted origin", async () => {
    const { post, cookie, csrf, refresh } = setup();
    await post()
      .set("Origin", "https://untrusted.invalid")
      .set("Cookie", cookie)
      .set("X-CSRF-Token", csrf)
      .expect(403);
    expect(refresh).not.toHaveBeenCalled();
  });
  it("requires a refresh cookie", async () => {
    const { post, refresh } = setup();
    await post().set("Origin", origin).expect(401);
    expect(refresh).not.toHaveBeenCalled();
  });
  it("rejects an invalid CSRF header", async () => {
    const { post, cookie, refresh } = setup();
    await post()
      .set("Origin", origin)
      .set("Cookie", cookie)
      .set("X-CSRF-Token", "invalid")
      .expect(403);
    expect(refresh).not.toHaveBeenCalled();
  });
  it("returns 429 before rotating when limited", async () => {
    const { valid, limit, refresh } = setup();
    limit.mockResolvedValue(30);
    const res = await valid().expect(429);
    expect(res.headers["retry-after"]).toBe("30");
    expect(refresh).not.toHaveBeenCalled();
  });
  it("fails closed if Redis is unavailable", async () => {
    const { valid, limit, refresh } = setup();
    limit.mockRejectedValue(
      new AppError("Service temporarily unavailable", 503, "SERVICE_UNAVAILABLE"),
    );
    await valid().expect(503);
    expect(refresh).not.toHaveBeenCalled();
  });
  it("clears the refresh cookie on a rejected credential", async () => {
    const { valid, refresh } = setup();
    refresh.mockRejectedValue(new AppError("Authentication required", 401, "UNAUTHORIZED"));
    const res = await valid().expect(401);
    expect(res.headers["set-cookie"]).toEqual(
      expect.arrayContaining([expect.stringContaining(`${authConfig.refreshCookieName}=;`)]),
    );
  });
});
