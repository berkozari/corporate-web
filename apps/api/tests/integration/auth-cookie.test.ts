import express from "express";
import cookieParser from "cookie-parser";
import request from "supertest";

import { describe, expect, it } from "vitest";

import { authConfig } from "../../src/config/auth.js";

import {
  clearRefreshCookie,
  getRefreshCookieOptions,
  readRefreshCookie,
  setRefreshCookie,
} from "../../src/lib/auth-cookie.js";

import { generateRefreshToken, getSessionExpiresAt } from "../../src/lib/refresh-token.js";

function setup() {
  const app = express();
  const { token } = generateRefreshToken();

  app.use(cookieParser());

  app.post("/set", (_req, res) => {
    setRefreshCookie(res, token, getSessionExpiresAt());

    res.sendStatus(204);
  });

  app.post("/clear", (_req, res) => {
    clearRefreshCookie(res);
    res.sendStatus(204);
  });

  app.get("/read", (req, res) => {
    res.json({
      matches: readRefreshCookie(req) === token,
    });
  });

  return { app, token };
}

describe("Authentication cookie security", () => {
  it("sets an HttpOnly refresh cookie", async () => {
    const { app } = setup();

    const response = await request(app).post("/set");

    expect(response.status).toBe(204);

    const cookies: unknown = response.headers["set-cookie"];

    expect(cookies).toEqual([expect.stringContaining("HttpOnly")]);

    expect(cookies).toEqual([expect.stringContaining("SameSite=Lax")]);

    expect(cookies).toEqual([expect.stringContaining("Path=/api/v1/auth")]);

    expect(response.headers["cache-control"]).toBe("no-store");
  });

  it("omits the cookie domain", () => {
    expect(getRefreshCookieOptions()).not.toHaveProperty("domain");
  });

  it("uses secure production cookie options", () => {
    expect(getRefreshCookieOptions(true).secure).toBe(true);
  });

  it("allows local HTTP development cookies", () => {
    expect(getRefreshCookieOptions(false).secure).toBe(false);
  });

  it("clears cookies using the authentication path", async () => {
    const { app } = setup();

    const response = await request(app).post("/clear");

    expect(response.status).toBe(204);

    const cookies: unknown = response.headers["set-cookie"];

    expect(cookies).toEqual([expect.stringContaining("Path=/api/v1/auth")]);

    expect(cookies).toEqual([expect.stringContaining("Expires=Thu, 01 Jan 1970")]);
  });

  it("reads a valid refresh cookie", async () => {
    const { app, token } = setup();

    const response = await request(app)
      .get("/read")
      .set("Cookie", `${authConfig.refreshCookieName}=${token}`);

    expect(response.body).toEqual({
      matches: true,
    });
  });

  it("rejects missing refresh cookies", async () => {
    const { app } = setup();

    const response = await request(app).get("/read");

    expect(response.body).toEqual({
      matches: false,
    });
  });

  it("rejects malformed refresh cookies", async () => {
    const { app } = setup();

    const response = await request(app)
      .get("/read")
      .set("Cookie", `${authConfig.refreshCookieName}=invalid`);

    expect(response.body).toEqual({
      matches: false,
    });
  });
});
