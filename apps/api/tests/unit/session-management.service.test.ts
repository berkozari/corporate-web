import { randomUUID } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import { signAccessToken } from "../../src/lib/jwt.js";
import { generateRefreshToken } from "../../src/lib/refresh-token.js";
import { SessionManagementService } from "../../src/services/session-management.service.js";
import type { SessionManagementRepository } from "../../src/repositories/session-management.repository.js";
async function setup() {
  const user = {
    id: randomUUID(),
    email: "user@example.invalid",
    displayName: "Test User",
    role: "EDITOR" as const,
  };
  const sessionId = randomUUID();
  const access = await signAccessToken({
    userId: user.id,
    sessionId,
    sessionExpiresAt: new Date(Date.now() + 600000),
  });
  const repository = {
    findActiveUser: vi.fn<SessionManagementRepository["findActiveUser"]>().mockResolvedValue(user),
    listActive: vi.fn<SessionManagementRepository["listActive"]>(),
    logout: vi.fn<SessionManagementRepository["logout"]>().mockResolvedValue(undefined),
    logoutAll: vi.fn<SessionManagementRepository["logoutAll"]>().mockResolvedValue("revoked"),
    revokeOwned: vi.fn<SessionManagementRepository["revokeOwned"]>().mockResolvedValue("revoked"),
  };
  return {
    user,
    sessionId,
    header: `Bearer ${access.token}`,
    repository,
    service: new SessionManagementService(repository),
  };
}
describe("Session management service", () => {
  it("uses current database user and verified claims", async () => {
    const { service, user, sessionId, header, repository } = await setup();
    const context = await service.authenticate(header);
    expect(context.user).toEqual(user);
    expect(context.claims.sessionId).toBe(sessionId);
    expect(repository.findActiveUser).toHaveBeenCalledOnce();
  });
  it.each([undefined, "Basic invalid", "Bearer invalid", "Bearer a,b"])(
    "rejects malformed authorization case %#",
    async (header) => {
      const { service, repository } = await setup();
      await expect(service.authenticate(header)).rejects.toMatchObject({ statusCode: 401 });
      expect(repository.findActiveUser).not.toHaveBeenCalled();
    },
  );
  it("rejects missing or inactive database sessions", async () => {
    const { service, header, repository } = await setup();
    repository.findActiveUser.mockResolvedValue(null);
    await expect(service.authenticate(header)).rejects.toMatchObject({ statusCode: 401 });
  });
  it("does not disguise database failures as invalid credentials", async () => {
    const { service, header, repository } = await setup();
    const error = new Error("dependency unavailable");
    repository.findActiveUser.mockRejectedValue(error);
    await expect(service.authenticate(header)).rejects.toBe(error);
  });
  it("passes only the refresh credential hash to logout", async () => {
    const { service, repository } = await setup();
    const credential = generateRefreshToken();
    await service.logout(credential.token);
    expect(repository.logout).toHaveBeenCalledWith(credential.tokenHash);
  });
  it("rejects mismatched logout-all credentials", async () => {
    const { service, header, repository } = await setup();
    const context = await service.authenticate(header);
    const credential = generateRefreshToken();
    repository.logoutAll.mockResolvedValue("unauthorized");
    await expect(service.logoutAll(context, credential.token)).rejects.toMatchObject({
      statusCode: 401,
    });
    expect(repository.logoutAll).toHaveBeenCalledWith(context.claims, credential.tokenHash);
  });
  it("maps unavailable owned targets to generic not found", async () => {
    const { service, header, repository } = await setup();
    const context = await service.authenticate(header);
    repository.revokeOwned.mockResolvedValue("not-found");
    await expect(service.revoke(context, randomUUID())).rejects.toMatchObject({ statusCode: 404 });
  });
});
