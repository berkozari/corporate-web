import { describe, expect, it, vi } from "vitest";

import { AdminBootstrapService } from "../../src/services/admin-bootstrap.service.js";

import { verifyPassword } from "../../src/lib/password.js";

import type { UserRepository } from "../../src/repositories/interfaces/user.repository.interface.js";

const input = {
  email: " ADMIN@EXAMPLE.INVALID ",
  displayName: " Initial Admin ",
  password: "verification-only-password",
};

function setup() {
  const bootstrapInitialAdmin = vi.fn<UserRepository["bootstrapInitialAdmin"]>();

  const service = new AdminBootstrapService({
    bootstrapInitialAdmin,
  });

  return { service, bootstrapInitialAdmin };
}

describe("AdminBootstrapService", () => {
  it("normalizes input and sends only the password hash", async () => {
    const { service, bootstrapInitialAdmin } = setup();

    bootstrapInitialAdmin.mockResolvedValue("created");

    await expect(service.execute(input)).resolves.toBe("created");

    expect(bootstrapInitialAdmin).toHaveBeenCalledTimes(1);

    const data = bootstrapInitialAdmin.mock.calls[0]?.[0];

    if (!data) {
      throw new Error("Repository input is missing");
    }

    expect(data.email).toBe("admin@example.invalid");
    expect(data.displayName).toBe("Initial Admin");
    expect(data).not.toHaveProperty("password");
    expect(data.passwordHash).not.toBe(input.password);

    await expect(verifyPassword(input.password, data.passwordHash)).resolves.toBe(true);
  });

  it("rejects invalid input before repository access", async () => {
    const { service, bootstrapInitialAdmin } = setup();

    await expect(
      service.execute({
        ...input,
        password: "short",
      }),
    ).rejects.toThrow();

    expect(bootstrapInitialAdmin).not.toHaveBeenCalled();
  });

  it("preserves idempotent bootstrap results", async () => {
    const { service, bootstrapInitialAdmin } = setup();

    bootstrapInitialAdmin.mockResolvedValue("already-exists");

    await expect(service.execute(input)).resolves.toBe("already-exists");
  });

  it("preserves blocked bootstrap results", async () => {
    const { service, bootstrapInitialAdmin } = setup();

    bootstrapInitialAdmin
      .mockResolvedValueOnce("admin-exists")
      .mockResolvedValueOnce("email-in-use");

    await expect(service.execute(input)).resolves.toBe("admin-exists");

    await expect(service.execute(input)).resolves.toBe("email-in-use");
  });
});
