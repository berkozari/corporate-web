import { beforeEach, describe, expect, it, vi } from "vitest";

import {
  SystemSettingConflictError,
  SystemSettingNotFoundError,
} from "../../src/errors/system-setting.errors.js";

import type { SystemSettingRepository } from "../../src/repositories/interfaces/system-setting.repository.interface.js";

import { SystemSettingService } from "../../src/services/system-setting.service.js";

import type { SystemSettingEntity } from "../../src/types/system-setting.types.js";

const entity: SystemSettingEntity = {
  id: "23ae75d4-7b67-4bc2-9df0-e027429946aa",
  key: "site.name",
  value: "Corporate Web",
  group: "GENERAL",
  description: null,
  isPublic: false,
  createdAt: new Date("2026-12-02T08:00:00.000Z"),
  updatedAt: new Date("2026-12-02T08:00:00.000Z"),
};

function createRepositoryMock() {
  return {
    findByKey: vi.fn<SystemSettingRepository["findByKey"]>(),
    findMany: vi.fn<SystemSettingRepository["findMany"]>(),
    findPage: vi.fn<SystemSettingRepository["findPage"]>(),
    create: vi.fn<SystemSettingRepository["create"]>(),
    updateByKey: vi.fn<SystemSettingRepository["updateByKey"]>(),
    deleteByKey: vi.fn<SystemSettingRepository["deleteByKey"]>(),
  };
}

describe("SystemSettingService", () => {
  let repository: ReturnType<typeof createRepositoryMock>;
  let service: SystemSettingService;

  beforeEach(() => {
    repository = createRepositoryMock();
    service = new SystemSettingService(repository);
  });

  it("rejects all generic writes to the reserved configuration key", async () => {
    await expect(service.create({ key: "site.configuration", value: {} })).rejects.toMatchObject({
      code: "SITE_CONFIGURATION_MANAGED_KEY",
    });
    await expect(service.update("site.configuration", { value: {} })).rejects.toMatchObject({
      code: "SITE_CONFIGURATION_MANAGED_KEY",
    });
    await expect(service.delete("site.configuration")).rejects.toMatchObject({
      code: "SITE_CONFIGURATION_MANAGED_KEY",
    });
    expect(repository.create).not.toHaveBeenCalled();
    expect(repository.updateByKey).not.toHaveBeenCalled();
    expect(repository.deleteByKey).not.toHaveBeenCalled();
  });
  it("returns a setting by key", async () => {
    repository.findByKey.mockResolvedValue(entity);

    const result = await service.getByKey("site.name");

    expect(result.key).toBe("site.name");
    expect(result.createdAt).toBe("2026-12-02T08:00:00.000Z");

    expect(repository.findByKey).toHaveBeenCalledWith("site.name");
  });

  it("throws when a setting does not exist", async () => {
    repository.findByKey.mockResolvedValue(null);

    await expect(service.getByKey("site.missing")).rejects.toBeInstanceOf(
      SystemSettingNotFoundError,
    );
  });

  it("rejects invalid keys before repository access", async () => {
    await expect(service.getByKey("invalid")).rejects.toThrow();

    expect(repository.findByKey).not.toHaveBeenCalled();
  });

  it("lists settings with default filters", async () => {
    repository.findMany.mockResolvedValue([entity]);

    const result = await service.list();

    expect(result).toHaveLength(1);

    expect(repository.findMany).toHaveBeenCalledWith({
      limit: 50,
    });
  });

  it("passes group filters to the repository", async () => {
    repository.findMany.mockResolvedValue([]);

    await service.list({
      group: "SEO",
      limit: 10,
    });

    expect(repository.findMany).toHaveBeenCalledWith({
      group: "SEO",
      limit: 10,
    });
  });

  it("rejects invalid list filters", async () => {
    await expect(service.list({ limit: 101 })).rejects.toThrow();

    expect(repository.findMany).not.toHaveBeenCalled();
  });

  it("creates a validated setting", async () => {
    repository.create.mockResolvedValue(entity);

    const result = await service.create({
      key: "site.name",
      value: "Corporate Web",
    });

    expect(result.key).toBe("site.name");

    expect(repository.create).toHaveBeenCalledWith({
      key: "site.name",
      value: "Corporate Web",
      group: "GENERAL",
    });
  });

  it("rejects invalid create inputs", async () => {
    await expect(
      service.create({
        key: "invalid",
        value: "Test",
      }),
    ).rejects.toThrow();

    expect(repository.create).not.toHaveBeenCalled();
  });

  it("propagates duplicate key conflicts", async () => {
    repository.create.mockRejectedValue(new SystemSettingConflictError());

    await expect(
      service.create({
        key: "site.name",
        value: "Test",
      }),
    ).rejects.toBeInstanceOf(SystemSettingConflictError);
  });

  it("updates a setting", async () => {
    repository.updateByKey.mockResolvedValue({
      ...entity,
      value: "Updated website",
    });

    const result = await service.update("site.name", {
      value: "Updated website",
    });

    expect(result.value).toBe("Updated website");

    expect(repository.updateByKey).toHaveBeenCalledWith("site.name", {
      value: "Updated website",
    });
  });

  it("preserves false boolean update values", async () => {
    repository.updateByKey.mockResolvedValue({
      ...entity,
      value: false,
    });

    const result = await service.update("site.name", { value: false });

    expect(result.value).toBe(false);

    expect(repository.updateByKey).toHaveBeenCalledWith("site.name", { value: false });
  });

  it("rejects empty updates", async () => {
    await expect(service.update("site.name", {})).rejects.toThrow();

    expect(repository.updateByKey).not.toHaveBeenCalled();
  });

  it("propagates missing setting update errors", async () => {
    repository.updateByKey.mockRejectedValue(new SystemSettingNotFoundError());

    await expect(
      service.update("site.missing", {
        value: true,
      }),
    ).rejects.toBeInstanceOf(SystemSettingNotFoundError);
  });

  it("deletes a setting by key", async () => {
    repository.deleteByKey.mockResolvedValue(undefined);

    await expect(service.delete("site.name")).resolves.toBeUndefined();

    expect(repository.deleteByKey).toHaveBeenCalledWith("site.name");
  });

  it("rejects invalid delete keys", async () => {
    await expect(service.delete("invalid")).rejects.toThrow();

    expect(repository.deleteByKey).not.toHaveBeenCalled();
  });

  it("returns paginated settings", async () => {
    repository.findPage.mockResolvedValue({
      items: [entity],
      total: 21,
    });

    const result = await service.listPage();

    expect(result.items).toHaveLength(1);

    expect(result.pagination).toEqual({
      page: 1,
      limit: 20,
      total: 21,
      totalPages: 2,
      hasNextPage: true,
      hasPreviousPage: false,
    });

    expect(repository.findPage).toHaveBeenCalledWith({
      page: 1,
      limit: 20,
      sortBy: "key",
      sortOrder: "asc",
    });
  });

  it("passes pagination and sorting filters", async () => {
    repository.findPage.mockResolvedValue({
      items: [],
      total: 0,
    });

    await service.listPage({
      page: "2",
      limit: "5",
      group: "SEO",
      sortBy: "createdAt",
      sortOrder: "desc",
    });

    expect(repository.findPage).toHaveBeenCalledWith({
      page: 2,
      limit: 5,
      group: "SEO",
      sortBy: "createdAt",
      sortOrder: "desc",
    });
  });

  it("rejects unsupported sorting fields", async () => {
    await expect(
      service.listPage({
        sortBy: "value",
      }),
    ).rejects.toThrow();

    expect(repository.findPage).not.toHaveBeenCalled();
  });

  it("rejects unsupported sorting directions", async () => {
    await expect(
      service.listPage({
        sortOrder: "random",
      }),
    ).rejects.toThrow();

    expect(repository.findPage).not.toHaveBeenCalled();
  });

  it("rejects invalid pagination before database access", async () => {
    await expect(service.listPage({ limit: 500 })).rejects.toThrow();

    expect(repository.findPage).not.toHaveBeenCalled();
  });
});
