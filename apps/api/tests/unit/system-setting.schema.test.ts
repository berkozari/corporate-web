import { describe, expect, it } from "vitest";

import {
  createSystemSettingSchema,
  settingKeySchema,
  systemSettingFiltersSchema,
  updateSystemSettingSchema,
} from "../../src/schemas/system-setting.schema.js";

describe("system setting schemas", () => {
  it.each(["site.name", "site.defaultLocale", "maintenance.enabled"])(
    "accepts a valid key: %s",
    (key) => {
      expect(settingKeySchema.safeParse(key).success).toBe(true);
    },
  );

  it.each(["", "site", "Site.name", "site..name", "site.name!"])(
    "rejects an invalid key: %s",
    (key) => {
      expect(settingKeySchema.safeParse(key).success).toBe(false);
    },
  );

  it("defaults to the GENERAL group", () => {
    const result = createSystemSettingSchema.parse({
      key: "site.name",
      value: "Corporate Web",
    });

    expect(result.group).toBe("GENERAL");
  });

  it("accepts structured JSON values", () => {
    const result = createSystemSettingSchema.safeParse({
      key: "site.config",
      value: {
        enabled: true,
        locales: ["tr", "en"],
        nested: { value: null },
      },
    });

    expect(result.success).toBe(true);
  });

  it("rejects top-level null values", () => {
    expect(
      createSystemSettingSchema.safeParse({
        key: "site.name",
        value: null,
      }).success,
    ).toBe(false);
  });

  it("rejects invalid groups", () => {
    expect(
      createSystemSettingSchema.safeParse({
        key: "site.name",
        value: "Test",
        group: "INVALID",
      }).success,
    ).toBe(false);
  });

  it("rejects descriptions over 500 characters", () => {
    expect(
      createSystemSettingSchema.safeParse({
        key: "site.name",
        value: "Test",
        description: "a".repeat(501),
      }).success,
    ).toBe(false);
  });

  it("rejects public visibility mass assignment", () => {
    expect(
      createSystemSettingSchema.safeParse({
        key: "site.name",
        value: "Test",
        isPublic: true,
      }).success,
    ).toBe(false);
  });

  it("rejects an empty update", () => {
    expect(updateSystemSettingSchema.safeParse({}).success).toBe(false);
  });

  it("accepts a false boolean update", () => {
    expect(
      updateSystemSettingSchema.parse({
        value: false,
      }).value,
    ).toBe(false);
  });

  it("allows clearing the description", () => {
    expect(
      updateSystemSettingSchema.parse({
        description: null,
      }).description,
    ).toBeNull();
  });

  it("rejects changes to the setting key", () => {
    expect(
      updateSystemSettingSchema.safeParse({
        key: "site.newName",
      }).success,
    ).toBe(false);
  });

  it("defaults to a limit of 50", () => {
    expect(systemSettingFiltersSchema.parse({}).limit).toBe(50);
  });

  it("rejects limits above 100", () => {
    expect(
      systemSettingFiltersSchema.safeParse({
        limit: 101,
      }).success,
    ).toBe(false);
  });
});
