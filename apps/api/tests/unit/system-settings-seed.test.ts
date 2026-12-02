import { describe, expect, it, vi } from "vitest";

import { seedSystemSettings, systemSettingsSeed } from "../../prisma/seeds/system-settings.seed.js";

import type { PrismaClient } from "../../src/generated/prisma/client.js";

describe("system settings seed data", () => {
  it("defines seven initial settings", () => {
    expect(systemSettingsSeed).toHaveLength(7);
  });

  it("defines unique setting keys", () => {
    const keys = systemSettingsSeed.map((setting) => setting.key);

    expect(new Set(keys).size).toBe(keys.length);
  });

  it("uses valid setting key names", () => {
    for (const setting of systemSettingsSeed) {
      expect(setting.key).toMatch(/^[a-z][a-zA-Z0-9]*(\.[a-z][a-zA-Z0-9]*)+$/);

      expect(setting.key.length).toBeLessThanOrEqual(150);
    }
  });

  it("keeps all initial settings private", () => {
    expect(systemSettingsSeed.every((setting) => setting.isPublic === false)).toBe(true);
  });

  it("defines Turkish as the default locale", () => {
    const setting = systemSettingsSeed.find((item) => item.key === "site.defaultLocale");

    expect(setting?.value).toBe("tr");
  });

  it("supports Turkish and English locales", () => {
    const setting = systemSettingsSeed.find((item) => item.key === "site.supportedLocales");

    expect(setting?.value).toEqual(["tr", "en"]);
  });

  it("disables maintenance mode by default", () => {
    const setting = systemSettingsSeed.find((item) => item.key === "maintenance.enabled");

    expect(setting?.value).toBe(false);
  });

  it("provides descriptions within database limits", () => {
    for (const setting of systemSettingsSeed) {
      expect(setting.description.length).toBeGreaterThan(0);

      expect(setting.description.length).toBeLessThanOrEqual(500);
    }
  });
});

describe("system settings seed behavior", () => {
  it("inserts settings without overwriting existing records", async () => {
    const createMany = vi.fn().mockResolvedValue({
      count: 7,
    });

    const client = {
      systemSetting: {
        createMany,
      },
    } as unknown as PrismaClient;

    await expect(seedSystemSettings(client)).resolves.toBe(7);

    expect(createMany).toHaveBeenCalledWith({
      data: systemSettingsSeed,
      skipDuplicates: true,
    });
  });

  it("reports zero inserted records when settings already exist", async () => {
    const client = {
      systemSetting: {
        createMany: vi.fn().mockResolvedValue({
          count: 0,
        }),
      },
    } as unknown as PrismaClient;

    await expect(seedSystemSettings(client)).resolves.toBe(0);
  });
});
