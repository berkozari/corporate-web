import { randomUUID } from "node:crypto";
import express from "express";
import cookieParser from "cookie-parser";
import request from "supertest";
import { describe, expect, it, vi } from "vitest";
import { loginResponseSchema, csrfResponseSchema } from "@corporate-web/contracts";
import { createAuthRouter } from "../../src/routes/auth.routes.js";
import { errorMiddleware } from "../../src/middlewares/error.middleware.js";
import { generateRefreshToken, getSessionExpiresAt } from "../../src/lib/refresh-token.js";
import { env } from "../../src/config/env.js";
import { AppError } from "../../src/utils/app-error.js";
import type { AuthService } from "../../src/services/auth.service.js";
const origin = env.CORS_ORIGINS[0] ?? "http://localhost:5173";
const body = { email: "login@example.invalid", password: "verification-password" };
function setup() {
  const refresh = generateRefreshToken();
  const login = vi.fn<AuthService["login"]>().mockResolvedValue({
    user: { id: randomUUID(), email: body.email, displayName: "Test User", role: "AUTHOR" },
    accessToken: "fixture-access-token",
    expiresIn: 900,
    refreshToken: refresh.token,
    sessionExpiresAt: getSessionExpiresAt(),
  });
  const loginLimit = vi.fn<(ip: string, email: string) => Promise<number>>().mockResolvedValue(0);
  const csrfLimit = vi.fn<(ip: string) => Promise<number>>().mockResolvedValue(0);
  const app = express();
  app.use(express.json());
  app.use(cookieParser());
  app.use("/api/v1/auth", createAuthRouter({ service: { login }, loginLimit, csrfLimit }));
  app.use(errorMiddleware);
  const agent = request.agent(app);
  async function csrf() {
    const response = await agent
      .get("/api/v1/auth/csrf")
      .set("Origin", origin)
      .set("X-CSRF-Token", "fetch")
      .expect(200);
    return csrfResponseSchema.parse(response.body).data.csrfToken;
  }
  return { app, agent, csrf, login, loginLimit, csrfLimit, refresh };
}
describe("Login HTTP security", () => {
  it("requires a custom CSRF fetch header", async () => {
    const { agent } = setup();
    await agent.get("/api/v1/auth/csrf").expect(403);
  });
  it("rejects an untrusted CSRF origin", async () => {
    const { agent } = setup();
    await agent
      .get("/api/v1/auth/csrf")
      .set("Origin", "https://untrusted.invalid")
      .set("X-CSRF-Token", "fetch")
      .expect(403);
  });
  it("rejects missing CSRF", async () => {
    const { agent, login } = setup();
    await agent.post("/api/v1/auth/login").set("Origin", origin).send(body).expect(403);
    expect(login).not.toHaveBeenCalled();
  });
  it("rejects missing login origin", async () => {
    const { agent, csrf } = setup();
    const token = await csrf();
    await agent.post("/api/v1/auth/login").set("X-CSRF-Token", token).send(body).expect(403);
  });
  it("rejects an untrusted login origin", async () => {
    const { agent, csrf } = setup();
    const token = await csrf();
    await agent
      .post("/api/v1/auth/login")
      .set("Origin", "https://untrusted.invalid")
      .set("X-CSRF-Token", token)
      .send(body)
      .expect(403);
  });
  it("returns only safe data and sets refresh cookie", async () => {
    const { agent, csrf, refresh, login } = setup();
    const token = await csrf();
    const res = await agent
      .post("/api/v1/auth/login")
      .set("Origin", origin)
      .set("X-CSRF-Token", token)
      .send(body)
      .expect(200);
    const result = loginResponseSchema.parse(res.body);
    expect(res.text).not.toContain(refresh.token);
    expect(res.headers["cache-control"]).toBe("no-store");
    expect(res.headers["set-cookie"]).toEqual(
      expect.arrayContaining([
        expect.stringContaining("corporate_web_refresh="),
        expect.stringContaining("HttpOnly"),
      ]),
    );
    expect(result.data.csrfToken).not.toBe(token);
    expect(login).toHaveBeenCalledOnce();
    await agent
      .post("/api/v1/auth/login")
      .set("Origin", origin)
      .set("X-CSRF-Token", token)
      .send(body)
      .expect(403);
  });
  it("rejects invalid request fields", async () => {
    const { agent, csrf, login } = setup();
    const token = await csrf();
    await agent
      .post("/api/v1/auth/login")
      .set("Origin", origin)
      .set("X-CSRF-Token", token)
      .send({ ...body, role: "ADMIN" })
      .expect(400);
    expect(login).not.toHaveBeenCalled();
  });
  it("returns 429 before credential verification", async () => {
    const { agent, csrf, loginLimit, login } = setup();
    loginLimit.mockResolvedValue(90);
    const token = await csrf();
    const res = await agent
      .post("/api/v1/auth/login")
      .set("Origin", origin)
      .set("X-CSRF-Token", token)
      .send(body)
      .expect(429);
    expect(res.headers["retry-after"]).toBe("90");
    expect(login).not.toHaveBeenCalled();
  });
  it("fails closed when rate limiting is unavailable", async () => {
    const { agent, csrf, loginLimit, login } = setup();
    loginLimit.mockRejectedValue(
      new AppError("Service temporarily unavailable", 503, "SERVICE_UNAVAILABLE"),
    );
    const token = await csrf();
    await agent
      .post("/api/v1/auth/login")
      .set("Origin", origin)
      .set("X-CSRF-Token", token)
      .send(body)
      .expect(503);
    expect(login).not.toHaveBeenCalled();
  });
  it("issues fresh session-bound CSRF using the refresh cookie", async () => {
    const { agent, csrf } = setup();
    const preToken = await csrf();
    const login = await agent
      .post("/api/v1/auth/login")
      .set("Origin", origin)
      .set("X-CSRF-Token", preToken)
      .send(body)
      .expect(200);
    const current = loginResponseSchema.parse(login.body).data.csrfToken;
    const renewed = await agent
      .get("/api/v1/auth/csrf?purpose=session")
      .set("Origin", origin)
      .set("X-CSRF-Token", "fetch")
      .expect(200);
    expect(csrfResponseSchema.parse(renewed.body).data.csrfToken).not.toBe(current);
  });
  it("requires a refresh cookie to issue session CSRF", async () => {
    const { agent } = setup();
    await agent
      .get("/api/v1/auth/csrf?purpose=session")
      .set("Origin", origin)
      .set("X-CSRF-Token", "fetch")
      .expect(401);
  });
});
