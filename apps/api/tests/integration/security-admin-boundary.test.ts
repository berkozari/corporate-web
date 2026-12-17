import { randomUUID } from "node:crypto";
import request from "supertest";
import { describe, expect, it, vi } from "vitest";
import { createApp } from "../../src/app.js";
import { openApiDocument } from "../../src/docs/openapi.spec.js";
import { SessionManagementService } from "../../src/services/session-management.service.js";

// A regression must not turn these requests into real database mutations.
vi.mock("../../src/lib/prisma.js", () => {
  const reject = () => {
    throw new Error("Unexpected database access in authorization boundary test");
  };
  const delegate = new Proxy({}, { get: () => reject });
  const prisma = new Proxy(
    {},
    {
      get: (_target, key) => (typeof key === "string" && key.startsWith("$") ? reject : delegate),
    },
  );
  return {
    prisma,
    checkDatabaseConnection: reject,
    connectDatabase: reject,
    disconnectDatabase: reject,
  };
});

const methods = ["get", "post", "put", "patch", "delete"] as const;
const fixtureId = randomUUID();
const endpoints = Object.entries(openApiDocument.paths)
  .filter(([path]) => path.startsWith("/api/v1/admin/"))
  .flatMap(([path, operations]) =>
    methods
      .filter((method) => Object.hasOwn(operations, method))
      .map((method) => ({
        method,
        template: path,
        path: path.replace(/\{([^}]+)\}/g, (_match, parameter: string) => {
          if (parameter === "locale") return "tr";
          if (parameter === "key") return `security.fixture${fixtureId.replace(/-/g, "")}`;
          return fixtureId;
        }),
      })),
  );

// No valid mutation body or existing resource ID is supplied. The role tests stub only
// authentication; actual route registration and authorization middleware remain active.
const app = createApp();
const userId = randomUUID();
const claims = {
  userId,
  sessionId: randomUUID(),
  tokenId: randomUUID(),
  issuedAt: 1,
  expiresAt: 9999999999,
};

describe("documented admin access boundaries", () => {
  it("covers the current documented admin operation inventory", () => {
    expect(endpoints.length).toBeGreaterThanOrEqual(209);
  });

  it.each(endpoints)("denies missing bearer: $method $template", async ({ method, path }) => {
    const response = await request(app)[method](path).expect(401);
    expect(response.headers["www-authenticate"]).toBe("Bearer");
    expect(response.headers["cache-control"]).toContain("no-store");
  });

  it.each(endpoints)("denies unprivileged roles: $method $template", async ({ method, path }) => {
    const authenticate = vi.spyOn(SessionManagementService.prototype, "authenticate");
    try {
      for (const role of ["EDITOR", "AUTHOR"] as const) {
        authenticate.mockResolvedValue({
          claims,
          user: { id: userId, email: "fixture@example.invalid", displayName: "Fixture", role },
        });
        const response = await request(app)
          [method](path)
          .set("Authorization", "Bearer fixture")
          .expect(403);
        expect(response.headers["cache-control"]).toContain("no-store");
      }
    } finally {
      authenticate.mockRestore();
    }
  });
});
