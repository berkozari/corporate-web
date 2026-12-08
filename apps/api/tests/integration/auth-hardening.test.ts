import express from "express";
import cookieParser from "cookie-parser";
import request from "supertest";
import { describe, expect, it, vi } from "vitest";
import { env } from "../../src/config/env.js";
import { authConfig } from "../../src/config/auth.js";
import { createCsrfToken, csrfCookieName, preSessionCookieName } from "../../src/lib/csrf.js";
import { generateRefreshToken } from "../../src/lib/refresh-token.js";
import { createAuthRouter } from "../../src/routes/auth.routes.js";
import { createRefreshRouter } from "../../src/routes/refresh.routes.js";
import { errorMiddleware } from "../../src/middlewares/error.middleware.js";
import { AppError } from "../../src/utils/app-error.js";
import type { AuthService } from "../../src/services/auth.service.js";
import type { RefreshService } from "../../src/services/refresh.service.js";

const origin = env.CORS_ORIGINS[0] ?? "http://localhost:5173";
function setup() {
  const login = vi.fn<AuthService["login"]>();
  const refresh = vi.fn<RefreshService["refresh"]>();
  const loginLimit = vi.fn<(ip: string, email: string) => Promise<number>>().mockResolvedValue(0);
  const limit = vi.fn<(ip: string) => Promise<number>>().mockResolvedValue(0);
  const app = express();
  app.set("trust proxy", false);
  app.use(express.json());
  app.use(cookieParser());
  app.use("/api/v1/auth", createAuthRouter({ service: { login }, loginLimit, csrfLimit: limit }));
  const refreshApp = express();
  refreshApp.set("trust proxy", false);
  refreshApp.use(express.json());
  refreshApp.use(cookieParser());
  refreshApp.use("/api/v1/auth", createRefreshRouter({ service: { refresh }, limit }));
  refreshApp.use(errorMiddleware);
  app.use(errorMiddleware);
  const current = generateRefreshToken();
  const csrf = createCsrfToken(`session:${current.tokenHash}`, 900);
  const cookies = `${authConfig.refreshCookieName}=${current.token}; ${csrfCookieName}=${csrf}`;
  const post = () =>
    request(refreshApp)
      .post("/api/v1/auth/refresh")
      .set("Origin", origin)
      .set("X-CSRF-Token", csrf);
  return { app, login, refresh, limit, current, csrf, cookies, post };
}

describe("Authentication hardening HTTP", () => {
  it("does not trust forwarded client addresses", async () => {
    const { app, limit } = setup();
    await request(app)
      .get("/api/v1/auth/csrf")
      .set("Origin", origin)
      .set("X-CSRF-Token", "fetch")
      .set("X-Forwarded-For", "198.51.100.1")
      .expect(200);
    await request(app)
      .get("/api/v1/auth/csrf")
      .set("Origin", origin)
      .set("X-CSRF-Token", "fetch")
      .set("X-Forwarded-For", "198.51.100.2")
      .expect(200);
    expect(limit).toHaveBeenCalledTimes(2);
    expect(limit.mock.calls[0]?.[0]).toBe(limit.mock.calls[1]?.[0]);
    expect(limit.mock.calls[0]?.[0]).not.toBe("198.51.100.1");
  });
  it("rejects duplicate refresh cookies before rotation", async () => {
    const { post, cookies, current, refresh } = setup();
    await post()
      .set("Cookie", `${cookies}; ${authConfig.refreshCookieName}=${current.token}`)
      .expect(401);
    expect(refresh).not.toHaveBeenCalled();
  });
  it("rejects duplicate CSRF cookies before rotation", async () => {
    const { post, cookies, csrf, refresh } = setup();
    await post().set("Cookie", `${cookies}; ${csrfCookieName}=${csrf}`).expect(403);
    expect(refresh).not.toHaveBeenCalled();
  });
  it("rejects duplicate pre-session cookies before login", async () => {
    const { app, login } = setup();
    const pre = generateRefreshToken().token;
    const csrf = createCsrfToken(`pre:${pre}`, 600);
    await request(app)
      .post("/api/v1/auth/login")
      .set("Origin", origin)
      .set("X-CSRF-Token", csrf)
      .set(
        "Cookie",
        `${preSessionCookieName}=${pre}; ${csrfCookieName}=${csrf}; ${preSessionCookieName}=${pre}`,
      )
      .send({ email: "fixture@example.invalid", password: "fixture-password" })
      .expect(403);
    expect(login).not.toHaveBeenCalled();
  });
  it("clears refresh and CSRF cookies after rejected credentials", async () => {
    const { post, cookies, refresh } = setup();
    refresh.mockRejectedValue(new AppError("Authentication required", 401, "UNAUTHORIZED"));
    const response = await post().set("Cookie", cookies).expect(401);
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(response.headers["set-cookie"]).toEqual(
      expect.arrayContaining([
        expect.stringContaining(`${authConfig.refreshCookieName}=;`),
        expect.stringContaining(`${csrfCookieName}=;`),
        expect.stringContaining(`${preSessionCookieName}=;`),
      ]),
    );
  });
  it("preserves cookies on transient dependency failure", async () => {
    const { post, cookies, refresh, limit } = setup();
    limit.mockRejectedValue(
      new AppError("Service temporarily unavailable", 503, "SERVICE_UNAVAILABLE"),
    );
    const response = await post().set("Cookie", cookies).expect(503);
    expect(limit).toHaveBeenCalledTimes(1);
    expect(response.headers["set-cookie"]).toBeUndefined();
    expect(refresh).not.toHaveBeenCalled();
  });
});
