import { describe, it, expect, vi } from "vitest";
import { SITE_LEGAL_CONSENT_KEY } from "@corporate-web/contracts";
import { SystemSettingService } from "../../src/services/system-setting.service.js";
import type { SystemSettingRepository } from "../../src/repositories/interfaces/system-setting.repository.interface.js";
describe("Legal managed setting", () => {
  it("rejects generic create, update and delete before persistence", async () => {
    const repository = { create: vi.fn(), updateByKey: vi.fn(), deleteByKey: vi.fn() };
    const service = new SystemSettingService(repository as unknown as SystemSettingRepository);
    await expect(service.create({ key: SITE_LEGAL_CONSENT_KEY, value: {} })).rejects.toMatchObject({
      statusCode: 409,
    });
    await expect(service.update(SITE_LEGAL_CONSENT_KEY, { value: {} })).rejects.toMatchObject({
      statusCode: 409,
    });
    await expect(service.delete(SITE_LEGAL_CONSENT_KEY)).rejects.toMatchObject({ statusCode: 409 });
    expect(repository.create).not.toHaveBeenCalled();
    expect(repository.updateByKey).not.toHaveBeenCalled();
    expect(repository.deleteByKey).not.toHaveBeenCalled();
  });
});
