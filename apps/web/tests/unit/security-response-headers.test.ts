import { describe, expect, it } from "vitest";
import { publicSecurityHeaders } from "../../src/security/response-headers";

describe("Public website security header baseline", () => {
  it("blocks embedding, object execution and cross-origin base URLs", () => {
    const headers = new Map(publicSecurityHeaders.map(({ key, value }) => [key, value]));
    expect(headers.get("X-Frame-Options")).toBe("DENY");
    expect(headers.get("X-Content-Type-Options")).toBe("nosniff");
    expect(headers.get("Content-Security-Policy")).toContain("frame-ancestors 'none'");
    expect(headers.get("Content-Security-Policy")).toContain("object-src 'none'");
    expect(headers.get("Content-Security-Policy")).toContain("base-uri 'self'");
  });

  it("does not claim a script or style execution policy for static Next.js pages", () => {
    const csp = publicSecurityHeaders.find(({ key }) => key === "Content-Security-Policy")?.value;
    expect(csp).toBeDefined();
    expect(csp).not.toMatch(/(?:default|script|style)-src/);
  });
});
