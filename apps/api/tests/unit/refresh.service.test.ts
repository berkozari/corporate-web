import { randomUUID } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import { RefreshService } from "../../src/services/refresh.service.js";
import type { RefreshSessionRepository } from "../../src/repositories/refresh-session.repository.js";
import { generateRefreshToken, hashRefreshToken } from "../../src/lib/refresh-token.js";
import { verifyAccessToken } from "../../src/lib/jwt.js";

function setup() {
  const rotate = vi.fn<RefreshSessionRepository["rotate"]>();
  const service = new RefreshService({ rotate });
  const credential = generateRefreshToken();
  const user = {
    id: randomUUID(),
    email: "refresh@example.invalid",
    displayName: "Test User",
    role: "AUTHOR" as const,
  };
  const sessionId = randomUUID();
  const expiresAt = new Date(Date.now() + 60000);
  return { rotate, service, credential, user, sessionId, expiresAt };
}
describe("Refresh service", () => {
  it("rotates hashes and issues an access token for the same session", async () => {
    const { rotate, service, credential, user, sessionId, expiresAt } = setup();
    rotate.mockResolvedValue({ kind: "rotated", user, sessionId, expiresAt });
    const result = await service.refresh(credential.token);
    expect(rotate).toHaveBeenCalledTimes(1);
    expect(rotate).toHaveBeenCalledWith(
      credential.tokenHash,
      hashRefreshToken(result.refreshToken),
    );
    expect(result.refreshToken).not.toBe(credential.token);
    expect(result.sessionExpiresAt).toEqual(expiresAt);
    const claims = await verifyAccessToken(result.accessToken);
    expect(claims?.sessionId).toBe(sessionId);
    expect(claims?.expiresAt).toBe(Math.floor(expiresAt.getTime() / 1000));
  });
  it.each(["invalid", "replay"] as const)("rejects %s results", async (kind) => {
    const { rotate, service, credential } = setup();
    rotate.mockResolvedValue({ kind });
    await expect(service.refresh(credential.token)).rejects.toMatchObject({ statusCode: 401 });
  });
  it("rejects malformed tokens before accessing the database", async () => {
    const { rotate, service } = setup();
    await expect(service.refresh("bad-token")).rejects.toMatchObject({ statusCode: 401 });
    expect(rotate).not.toHaveBeenCalled();
  });
  it("propagates unexpected storage errors", async () => {
    const { rotate, service, credential } = setup();
    rotate.mockRejectedValue(new Error("storage failure"));
    await expect(service.refresh(credential.token)).rejects.toThrow("storage failure");
  });
  it("rejects sessions that expire before issuance", async () => {
    const { rotate, service, credential, user, sessionId } = setup();
    rotate.mockResolvedValue({ kind: "rotated", user, sessionId, expiresAt: new Date(0) });
    await expect(service.refresh(credential.token)).rejects.toMatchObject({ statusCode: 401 });
  });
});
