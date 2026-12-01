import { describe, expect, it } from "vitest";

import { envSchema } from "../../src/config/env.schema.js";

describe("Environment configuration", () => {
  it("provides valid default configuration", () => {
    const result = envSchema.parse({});

    expect(result.NODE_ENV).toBe("development");
    expect(result.PORT).toBe(4000);
    expect(result.HOST).toBe("127.0.0.1");
  });

  it("rejects an invalid port", () => {
    const result = envSchema.safeParse({
      PORT: "99999",
    });

    expect(result.success).toBe(false);
  });

  it("rejects an invalid environment", () => {
    const result = envSchema.safeParse({
      NODE_ENV: "invalid",
    });

    expect(result.success).toBe(false);
  });

  it("parses multiple CORS origins", () => {
    const result = envSchema.parse({
      CORS_ORIGINS: "http://localhost:3000, http://localhost:5173",
    });

    expect(result.CORS_ORIGINS).toEqual(["http://localhost:3000", "http://localhost:5173"]);
  });

  it.each([
    "*",
    "invalid-url",
    "ftp://example.com",
    "https://example.com/path",
    "https://example.com?query=value",
    "https://example.com#fragment",
    "https://user:password@example.com",
    "https://example.com/",
    "http://localhost:99999",
    "http://localhost:3000,*",
    "",
  ])("rejects invalid CORS origin: %s", (origin) => {
    const result = envSchema.safeParse({
      CORS_ORIGINS: origin,
    });

    expect(result.success).toBe(false);
  });

  it.each([
    "http://localhost:3000",
    "http://127.0.0.1:5173",
    "https://example.com",
    "https://admin.example.com",
    "https://example.com:8443",
  ])("accepts valid CORS origin: %s", (origin) => {
    const result = envSchema.safeParse({
      CORS_ORIGINS: origin,
    });

    expect(result.success).toBe(true);
  });

  it("rejects an invalid body limit", () => {
    const result = envSchema.safeParse({
      BODY_LIMIT: "invalid",
    });

    expect(result.success).toBe(false);
  });
});
