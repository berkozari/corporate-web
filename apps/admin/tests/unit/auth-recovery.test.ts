import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import type { LoginData } from "@corporate-web/contracts";
import { authStore } from "@/stores/auth.store";
import { apiClient } from "@/services/api/api-client";
import { authenticatedRequest } from "@/services/api/authenticated-api";
import { ApiError } from "@/services/api/api-error";
import { sessionService } from "@/features/auth/services/session.service";

vi.mock("@/services/api/api-client", () => ({ apiClient: { request: vi.fn() } }));
vi.mock("@/features/auth/services/session.service", () => ({
  sessionService: { observeBoundary: vi.fn(), refreshSession: vi.fn() },
}));
const data: LoginData = {
  user: {
    id: "550e8400-e29b-41d4-a716-446655440000",
    email: "admin@example.com",
    displayName: "Test Admin",
    role: "ADMIN",
  },
  accessToken: "old-token",
  csrfToken: "fixture-csrf",
  expiresIn: 900,
  tokenType: "Bearer",
};
const unauthorized = () =>
  new ApiError({
    kind: "http",
    status: 401,
    code: "UNAUTHORIZED",
    message: "Fixture unauthorized",
  });
function login(issuedAt = Date.now()) {
  const generation = authStore.getState().beginTransition();
  authStore.getState().acceptSession(generation, data, issuedAt);
}
beforeEach(() => {
  vi.resetAllMocks();
  login();
  vi.mocked(sessionService.observeBoundary).mockReturnValue(true);
  vi.mocked(sessionService.refreshSession).mockImplementation(async () => {
    authStore
      .getState()
      .rotateSession(authStore.getState().generation, { ...data, accessToken: "new-token" });
  });
});
afterEach(() => {
  authStore.getState().clearSession(authStore.getState().generation);
});

describe("Authenticated request recovery", () => {
  it("retries GET once with the new bearer token", async () => {
    vi.mocked(apiClient.request).mockRejectedValueOnce(unauthorized()).mockResolvedValueOnce("ok");
    await expect(authenticatedRequest("/users/me", z.string())).resolves.toBe("ok");
    expect(sessionService.refreshSession).toHaveBeenCalledTimes(1);
    expect(apiClient.request).toHaveBeenCalledTimes(2);
    expect(apiClient.request).toHaveBeenNthCalledWith(
      2,
      "/users/me",
      expect.anything(),
      expect.objectContaining({ headers: { Authorization: "Bearer new-token" } }),
    );
  });
  it("does not replay a rejected POST", async () => {
    vi.mocked(apiClient.request).mockRejectedValue(unauthorized());
    await expect(
      authenticatedRequest("/admin/settings", z.string(), { method: "POST" }),
    ).rejects.toMatchObject({ status: 401 });
    expect(sessionService.refreshSession).not.toHaveBeenCalled();
    expect(apiClient.request).toHaveBeenCalledTimes(1);
  });
  it("refreshes an almost-expired access token before transport", async () => {
    login(Date.now() - 880_000);
    vi.mocked(apiClient.request).mockResolvedValue("ok");
    await authenticatedRequest("/users/me", z.string());
    expect(sessionService.refreshSession).toHaveBeenCalledTimes(1);
    expect(apiClient.request).toHaveBeenCalledWith(
      "/users/me",
      expect.anything(),
      expect.objectContaining({ headers: { Authorization: "Bearer new-token" } }),
    );
  });
  it("rejects a request if the session scope changes during recovery", async () => {
    vi.mocked(apiClient.request).mockRejectedValueOnce(unauthorized());
    vi.mocked(sessionService.refreshSession).mockImplementation(async () => {
      login();
    });
    await expect(authenticatedRequest("/users/me", z.string())).rejects.toMatchObject({
      code: "AUTH_STATE_CHANGED",
    });
    expect(apiClient.request).toHaveBeenCalledTimes(1);
  });
});
