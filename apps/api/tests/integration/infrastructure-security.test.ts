import express from "express";
import request from "supertest";
import { describe, expect, it } from "vitest";
import { createApp } from "../../src/app.js";
import { env } from "../../src/config/env.js";
import { createTrustProxy } from "../../src/config/trusted-proxy.js";

describe("Infrastructure HTTP boundaries", () => {
  const app = createApp();

  it.each([undefined, "null", "https://untrusted.example"])(
    "does not grant CORS credentials for origin %s and varies by origin",
    async (origin) => {
      const req = request(app).get("/api/v1/health");
      if (origin !== undefined) req.set("Origin", origin);
      const response = await req.expect(200);
      expect(response.headers["access-control-allow-origin"]).toBeUndefined();
      expect(response.headers["access-control-allow-credentials"]).toBeUndefined();
      expect(response.headers.vary).toMatch(/\bOrigin\b/i);
    },
  );

  it("allows only the configured credentialed preflight", async () => {
    const origin = env.CORS_ORIGINS[0]!;
    const response = await request(app)
      .options("/api/v1/health")
      .set("Origin", origin)
      .set("Access-Control-Request-Method", "GET")
      .set("Access-Control-Request-Headers", "Authorization")
      .expect(204);
    expect(response.headers["access-control-allow-origin"]).toBe(origin);
    expect(response.headers["access-control-allow-credentials"]).toBe("true");
    expect(response.headers.vary).toMatch(/\bOrigin\b/i);
  });

  it("does not grant a denied preflight CORS access", async () => {
    const response = await request(app)
      .options("/api/v1/health")
      .set("Origin", "https://untrusted.example")
      .set("Access-Control-Request-Method", "GET");
    expect(response.headers["access-control-allow-origin"]).toBeUndefined();
    expect(response.headers["access-control-allow-credentials"]).toBeUndefined();
    expect(response.headers.vary).toMatch(/\bOrigin\b/i);
  });

  it("retains API Helmet protections", async () => {
    const response = await request(app).get("/api/v1/health").expect(200);
    expect(response.headers["x-content-type-options"]).toBe("nosniff");
    expect(response.headers["content-security-policy"]).toContain("frame-ancestors 'self'");
    expect(response.headers["x-powered-by"]).toBeUndefined();
  });

  it("ignores forwarded client IP by default and only accepts the nearest forwarded hop when opted in", async () => {
    const direct = express();
    direct.set("trust proxy", createTrustProxy([]));
    direct.get("/", (req, res) => {
      res.json({ ip: req.ip });
    });
    const proxied = express();
    proxied.set("trust proxy", createTrustProxy(["127.0.0.1", "::1"]));
    proxied.get("/", (req, res) => {
      res.json({ ip: req.ip });
    });
    const forwarded = "198.51.100.5, 203.0.113.9";
    const a = await request(direct).get("/").set("X-Forwarded-For", forwarded).expect(200);
    const b = await request(proxied).get("/").set("X-Forwarded-For", forwarded).expect(200);
    expect(a.body.ip).not.toBe("198.51.100.5");
    expect(a.body.ip).not.toBe("203.0.113.9");
    expect(b.body.ip).toBe("203.0.113.9");
  });
});
