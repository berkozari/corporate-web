import { describe, expect, it } from "vitest";
import { createCsrfToken, verifyCsrfToken } from "../../src/lib/csrf.js";
const now = 1_800_000_000_000;
const token = () => createCsrfToken("pre:fixture", 600, now);
describe("CSRF signing", () => {
  it("verifies matching token and binding", () => {
    const t = token();
    expect(verifyCsrfToken("pre:fixture", t, t, now)).toBe(true);
  });
  it("rejects different bindings", () => {
    const t = token();
    expect(verifyCsrfToken("session:fixture", t, t, now)).toBe(false);
  });
  it("rejects mismatched cookie and header", () => {
    expect(verifyCsrfToken("pre:fixture", token(), token(), now)).toBe(false);
  });
  it("rejects missing cookie or header", () => {
    const t = token();
    expect(verifyCsrfToken("pre:fixture", null, t, now)).toBe(false);
    expect(verifyCsrfToken("pre:fixture", t, undefined, now)).toBe(false);
  });
  it("rejects expired tokens", () => {
    const t = token();
    expect(verifyCsrfToken("pre:fixture", t, t, now + 600000)).toBe(false);
  });
  it("rejects forged signatures even if cookie and header match", () => {
    const t = token();
    const forged = t.slice(0, -1) + (t.endsWith("0") ? "1" : "0");
    expect(verifyCsrfToken("pre:fixture", forged, forged, now)).toBe(false);
  });
});
