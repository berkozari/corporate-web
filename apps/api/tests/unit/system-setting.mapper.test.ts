import { describe, expect, it } from "vitest";

import { toSystemSettingDto } from "../../src/mappers/system-setting.mapper.js";

import type { SystemSettingEntity } from "../../src/types/system-setting.types.js";

const entity: SystemSettingEntity = {
  id: "23ae75d4-7b67-4bc2-9df0-e027429946aa",
  key: "site.name",
  value: "Corporate Web",
  group: "GENERAL",
  description: null,
  isPublic: false,
  createdAt: new Date("2026-12-02T08:00:00.000Z"),
  updatedAt: new Date("2026-12-02T09:00:00.000Z"),
};

describe("system setting mapper", () => {
  it("maps domain fields", () => {
    const result = toSystemSettingDto(entity);

    expect(result.id).toBe(entity.id);
    expect(result.key).toBe(entity.key);
    expect(result.value).toBe(entity.value);
    expect(result.group).toBe(entity.group);
  });

  it("serializes timestamps as ISO strings", () => {
    const result = toSystemSettingDto(entity);

    expect(result.createdAt).toBe("2026-12-02T08:00:00.000Z");

    expect(result.updatedAt).toBe("2026-12-02T09:00:00.000Z");
  });

  it("does not expose undeclared entity fields", () => {
    const result = toSystemSettingDto({
      ...entity,
      internalSecret: "not-for-response",
    } as SystemSettingEntity & {
      internalSecret: string;
    });

    expect(result).not.toHaveProperty("internalSecret");
  });
});
