import { randomUUID } from "node:crypto";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { AuthService } from "../../src/services/auth.service.js";
import { hashPassword } from "../../src/lib/password.js";
import { hashRefreshToken } from "../../src/lib/refresh-token.js";
import { verifyAccessToken } from "../../src/lib/jwt.js";
import type { UserRepository } from "../../src/repositories/interfaces/user.repository.interface.js";
import type { AuthSessionRepository } from "../../src/repositories/auth-session.repository.js";
const password = "verification-only-password";
const safeUser = {
  id: randomUUID(),
  email: "auth-test@example.invalid",
  displayName: "Auth Test",
  role: "AUTHOR" as const,
};
let passwordHash: string;
beforeAll(async () => {
  passwordHash = await hashPassword(password);
});
function setup(active = true) {
  const findByEmail = vi
    .fn<UserRepository["findByEmail"]>()
    .mockResolvedValue({ ...safeUser, passwordHash, isActive: active });
  const createForLogin = vi
    .fn<AuthSessionRepository["createForLogin"]>()
    .mockResolvedValue(safeUser);
  return {
    findByEmail,
    createForLogin,
    service: new AuthService({ findByEmail }, { createForLogin }),
  };
}
describe("AuthService login", () => {
  it("normalizes email and persists only refresh hash", async () => {
    const { service, findByEmail, createForLogin } = setup();
    const result = await service.login({ email: ` ${safeUser.email.toUpperCase()} `, password });
    expect(findByEmail).toHaveBeenCalledWith(safeUser.email);
    const data = createForLogin.mock.calls[0]?.[0];
    expect(data?.refreshTokenHash).toBe(hashRefreshToken(result.refreshToken));
    expect(data).not.toHaveProperty("refreshToken");
    expect(data).not.toHaveProperty("password");
    expect(result.user).toEqual(safeUser);
    expect((await verifyAccessToken(result.accessToken))?.sessionId).toBe(data?.id);
  });
  it("rejects wrong passwords", async () => {
    const { service, createForLogin } = setup();
    await expect(service.login({ email: safeUser.email, password: "wrong" })).rejects.toMatchObject(
      { statusCode: 401, message: "Invalid email or password" },
    );
    expect(createForLogin).not.toHaveBeenCalled();
  });
  it("rejects unknown users with the same error", async () => {
    const { service, findByEmail, createForLogin } = setup();
    findByEmail.mockResolvedValue(null);
    await expect(service.login({ email: safeUser.email, password })).rejects.toMatchObject({
      statusCode: 401,
      message: "Invalid email or password",
    });
    expect(createForLogin).not.toHaveBeenCalled();
  });
  it("rejects inactive accounts", async () => {
    const { service, createForLogin } = setup(false);
    await expect(service.login({ email: safeUser.email, password })).rejects.toMatchObject({
      statusCode: 401,
    });
    expect(createForLogin).not.toHaveBeenCalled();
  });
  it("rejects if account changed before session persistence", async () => {
    const { service, createForLogin } = setup();
    createForLogin.mockResolvedValue(null);
    await expect(service.login({ email: safeUser.email, password })).rejects.toMatchObject({
      statusCode: 401,
    });
  });
});
