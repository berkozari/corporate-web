import { describe, expect, it } from "vitest";
import { normalizeRateLimitIp } from "../../src/lib/rate-limit-identity.js";
import { readUniqueCookie, readUniqueHeader } from "../../src/lib/security-credentials.js";

describe("Authentication credential parsing", () => {
  it("accepts one case-insensitive header", () => {
    expect(readUniqueHeader({ rawHeaders: ["ORIGIN", "https://example.invalid"] }, "Origin")).toBe(
      "https://example.invalid",
    );
  });
  it("distinguishes missing headers", () => {
    expect(readUniqueHeader({ rawHeaders: [] }, "Origin")).toBeUndefined();
  });
  it("rejects duplicate headers even if identical", () => {
    expect(
      readUniqueHeader(
        { rawHeaders: ["Authorization", "Bearer fixture", "authorization", "Bearer fixture"] },
        "Authorization",
      ),
    ).toBe("");
  });
  it("rejects a duplicate origin rather than treating it as absent", () => {
    expect(
      readUniqueHeader(
        { rawHeaders: ["Origin", "https://example.invalid", "origin", "null"] },
        "Origin",
      ),
    ).toBe("");
  });
  it("accepts exactly one parsed cookie", () => {
    expect(
      readUniqueCookie(
        { rawHeaders: ["Cookie", "session=fixture; other=1"], cookies: { session: "fixture" } },
        "session",
      ),
    ).toBe("fixture");
  });
  it("rejects duplicate cookies in one header", () => {
    expect(
      readUniqueCookie(
        {
          rawHeaders: ["Cookie", "session=fixture; session=other"],
          cookies: { session: "fixture" },
        },
        "session",
      ),
    ).toBeNull();
  });
  it("rejects duplicates in separate cookie headers", () => {
    expect(
      readUniqueCookie(
        {
          rawHeaders: ["Cookie", "session=fixture", "cookie", "session=other"],
          cookies: { session: "fixture" },
        },
        "session",
      ),
    ).toBeNull();
  });
  it("rejects missing or non-string parsed cookies", () => {
    expect(
      readUniqueCookie({ rawHeaders: [], cookies: { session: "fixture" } }, "session"),
    ).toBeNull();
    expect(
      readUniqueCookie(
        { rawHeaders: ["Cookie", "session=fixture"], cookies: { session: {} } },
        "session",
      ),
    ).toBeNull();
  });
});

describe("Rate limit identities", () => {
  it("preserves IPv4 identity", () => {
    expect(normalizeRateLimitIp("192.0.2.1")).toBe("ipv4:192.0.2.1");
  });
  it("unifies IPv4-mapped IPv6 representations", () => {
    expect(normalizeRateLimitIp("::ffff:192.0.2.1")).toBe(normalizeRateLimitIp("192.0.2.1"));
    expect(normalizeRateLimitIp("0:0:0:0:0:ffff:c000:201")).toBe(normalizeRateLimitIp("192.0.2.1"));
  });
  it("groups equivalent IPv6 prefixes", () => {
    expect(normalizeRateLimitIp("2001:0DB8:ABCD:1234::1")).toBe(
      normalizeRateLimitIp("2001:db8:abcd:1234:ffff::9"),
    );
  });
  it("separates different IPv6 /64 networks", () => {
    expect(normalizeRateLimitIp("2001:db8:1:2::1")).not.toBe(
      normalizeRateLimitIp("2001:db8:1:3::1"),
    );
  });
  it("handles IPv6 scope identifiers", () => {
    expect(normalizeRateLimitIp("fe80::1%en0")).toBe(normalizeRateLimitIp("fe80::2%en1"));
  });
  it("uses a shared fallback for invalid inputs", () => {
    expect(normalizeRateLimitIp("not-an-ip")).toBe("unknown");
    expect(normalizeRateLimitIp("192.0.2.1, 198.51.100.1")).toBe("unknown");
  });
});
