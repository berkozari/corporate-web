import { describe, expect, it } from "vitest";
import { adminDataKeys } from "@/lib/admin-data-keys";
import { createSettingSchema, parseSettingForm } from "@/features/settings/schemas/settings.schema";
import {
  otherSessionId,
  readinessResponseSchema,
} from "@/features/dashboard/services/dashboard.api";
const form = { key: "verification.example", group: "GENERAL", description: "", value: '"hello"' };
describe("Dashboard foundation", () => {
  it.each(["true", "42", '"hello"', '{"enabled":true}', "[1,2]"])(
    "preserves JSON type: %s",
    (value) => expect(parseSettingForm({ ...form, value }).value).toEqual(JSON.parse(value)),
  );
  it.each(["null", "{bad}", "hello"])("rejects invalid value %s", (value) =>
    expect(() => parseSettingForm({ ...form, value })).toThrow(),
  );
  it.each(["../other", "single", "Site.name", "site..name"])("rejects invalid key %s", (key) =>
    expect(() => parseSettingForm({ ...form, key })).toThrow(),
  );
  it("rejects unknown groups", () =>
    expect(() => parseSettingForm({ ...form, group: "UNKNOWN" })).toThrow());
  it("rejects server-managed fields", () =>
    expect(
      createSettingSchema.safeParse({ ...parseSettingForm(form), isPublic: true }).success,
    ).toBe(false));
  it("normalizes empty descriptions", () => expect(parseSettingForm(form).description).toBeNull());
  it("scopes cache by identity, page and filter", () => {
    expect(adminDataKeys.settingsPage("a", 1, "")).not.toEqual(
      adminDataKeys.settingsPage("b", 1, ""),
    );
    expect(adminDataKeys.settingsPage("a", 1, "")).not.toEqual(
      adminDataKeys.settingsPage("a", 2, "SEO"),
    );
    expect(adminDataKeys.sessions("a")).toEqual(adminDataKeys.sessionPage("a", 1).slice(0, -1));
  });
  it("accepts only confirmed readiness", () => {
    expect(
      readinessResponseSchema.safeParse({ success: true, data: { status: "ready" } }).success,
    ).toBe(true);
    expect(
      readinessResponseSchema.safeParse({ success: true, data: { status: "down" } }).success,
    ).toBe(false);
  });
  it("rejects revoking the current session", () =>
    expect(() =>
      otherSessionId({ id: "550e8400-e29b-41d4-a716-446655440000", isCurrent: true }),
    ).toThrow());
  it("validates other session identifiers", () => {
    expect(() => otherSessionId({ id: "../logout", isCurrent: false })).toThrow();
    expect(otherSessionId({ id: "550e8400-e29b-41d4-a716-446655440000", isCurrent: false })).toBe(
      "550e8400-e29b-41d4-a716-446655440000",
    );
  });
});
