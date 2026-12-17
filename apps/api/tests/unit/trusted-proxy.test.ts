import { describe, expect, it } from "vitest";
import { canonicalProxyIp, createTrustProxy } from "../../src/config/trusted-proxy.js";
import { envSchema } from "../../src/config/env.schema.js";

const validEnv = {
  AUTH_JWT_SECRET: "ab".repeat(32),
  AUTH_CSRF_SECRET: "cd".repeat(32),
  REDIS_URL: "redis://127.0.0.1:6382",
  DATABASE_URL: "postgresql://test_user:test_password@127.0.0.1:5435/corporate_web_test",
};

describe("Immediate reverse proxy trust", () => {
  it("does not trust forwarded addresses by default", () => {
    expect(createTrustProxy([])).toBe(false);
    expect(envSchema.parse(validEnv).TRUSTED_PROXY_IPS).toEqual([]);
  });

  it("trusts only an exact address at the immediate hop", () => {
    const trust = createTrustProxy(["127.0.0.1", "2001:db8::1"]);
    expect(typeof trust).toBe("function");
    if (typeof trust !== "function") throw new Error("Expected trust function");
    expect(trust("::ffff:127.0.0.1", 0)).toBe(true);
    expect(trust("2001:0db8:0:0:0:0:0:1", 0)).toBe(true);
    expect(trust("2001:db8::2", 0)).toBe(false);
    expect(trust("127.0.0.1", 1)).toBe(false);
    expect(trust("198.51.100.1", 0)).toBe(false);
  });

  it.each([
    "*",
    "true",
    "1",
    "loopback",
    "10.0.0.0/8",
    "proxy.local",
    "127.0.0.1,",
    "fe80::1%eth0",
  ])("rejects broad or invalid proxy configuration %s", (value) => {
    expect(envSchema.safeParse({ ...validEnv, TRUSTED_PROXY_IPS: value }).success).toBe(false);
  });

  it("canonicalizes equivalent mapped IPv4 addresses without grouping networks", () => {
    expect(canonicalProxyIp("::ffff:7f00:1")).toBe("127.0.0.1");
    expect(canonicalProxyIp("2001:db8::1")).not.toBe(canonicalProxyIp("2001:db8::2"));
  });
});
