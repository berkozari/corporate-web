import { describe, expect, it } from "vitest";

import { Prisma, SettingGroup } from "../../src/generated/prisma/client.js";

describe("database model contracts", () => {
  it("exposes the SystemSetting model", () => {
    expect(Prisma.ModelName.SystemSetting).toBe("SystemSetting");
  });

  it("exposes all supported setting groups", () => {
    expect(Object.values(SettingGroup).sort()).toEqual(["CONTACT", "GENERAL", "SEO", "SYSTEM"]);
  });

  it("exposes the SystemSetting scalar fields", () => {
    expect(Object.values(Prisma.SystemSettingScalarFieldEnum).sort()).toEqual([
      "createdAt",
      "description",
      "group",
      "id",
      "isPublic",
      "key",
      "updatedAt",
      "value",
    ]);
  });

  it("supports the general setting group", () => {
    expect(SettingGroup.GENERAL).toBe("GENERAL");
  });

  it("supports the system setting group", () => {
    expect(SettingGroup.SYSTEM).toBe("SYSTEM");
  });
});
