import { randomUUID } from "node:crypto";
import express from "express";
import request from "supertest";
import { describe, expect, it, vi } from "vitest";
import {
  createSystemSettingRouter,
  type SettingsRouteDependencies,
} from "../../src/routes/system-setting.routes.js";
import { errorMiddleware } from "../../src/middlewares/error.middleware.js";
import { authenticationRequired } from "../../src/services/session-management.service.js";
import { AppError } from "../../src/utils/app-error.js";
import { requirePermissions } from "../../src/middlewares/authorize.middleware.js";

const endpoint = "/api/v1/admin/settings";
const key = "verification.setting";
function setup(role: "ADMIN" | "EDITOR" | "AUTHOR" = "ADMIN") {
  const user = { id: randomUUID(), email: "user@example.invalid", displayName: "Test User", role };
  const context = {
    user,
    claims: {
      userId: user.id,
      sessionId: randomUUID(),
      tokenId: randomUUID(),
      issuedAt: 1,
      expiresAt: 9999999999,
    },
  };
  const row = {
    id: randomUUID(),
    key,
    value: "fixture",
    group: "GENERAL" as const,
    description: null,
    isPublic: false,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };
  const auth = {
    authenticate: vi
      .fn<SettingsRouteDependencies["auth"]["authenticate"]>()
      .mockResolvedValue(context),
  };
  const settings = {
    listPage: vi.fn<SettingsRouteDependencies["settings"]["listPage"]>().mockResolvedValue({
      items: [row],
      pagination: {
        page: 1,
        limit: 20,
        total: 1,
        totalPages: 1,
        hasNextPage: false,
        hasPreviousPage: false,
      },
    }),
    getByKey: vi.fn<SettingsRouteDependencies["settings"]["getByKey"]>().mockResolvedValue(row),
    create: vi.fn<SettingsRouteDependencies["settings"]["create"]>().mockResolvedValue(row),
    update: vi.fn<SettingsRouteDependencies["settings"]["update"]>().mockResolvedValue(row),
    delete: vi.fn<SettingsRouteDependencies["settings"]["delete"]>().mockResolvedValue(undefined),
  };
  const limit = vi.fn<SettingsRouteDependencies["limit"]>().mockResolvedValue(0);
  const app = express();
  app.use(express.json());
  app.use(endpoint, createSystemSettingRouter({ auth, settings, limit }));
  app.use(errorMiddleware);
  return { app, auth, settings, limit, context };
}
describe("System settings authorization", () => {
  it("requires authentication before accessing settings", async () => {
    const { app, auth, settings } = setup();
    auth.authenticate.mockRejectedValue(authenticationRequired());
    const res = await request(app).get(endpoint).expect(401);
    expect(res.headers["www-authenticate"]).toBe("Bearer");
    expect(settings.listPage).not.toHaveBeenCalled();
  });
  it.each(["EDITOR", "AUTHOR"] as const)("blocks every settings operation for %s", async (role) => {
    const { app, settings, limit } = setup(role);
    await request(app).get(endpoint).expect(403);
    await request(app).get(`${endpoint}/${key}`).expect(403);
    await request(app).post(endpoint).send({ key, value: true }).expect(403);
    await request(app).patch(`${endpoint}/${key}`).send({ value: false }).expect(403);
    await request(app).delete(`${endpoint}/${key}`).expect(403);
    for (const operation of Object.values(settings)) expect(operation).not.toHaveBeenCalled();
    expect(limit).not.toHaveBeenCalled();
  });
  it("lists paginated settings for ADMIN with no-store", async () => {
    const { app, settings } = setup();
    const res = await request(app).get(endpoint).expect(200);
    expect(res.headers["cache-control"]).toBe("no-store");
    expect(res.body.meta.pagination.total).toBe(1);
    expect(settings.listPage).toHaveBeenCalledOnce();
  });
  it("allows ADMIN to read, create, update and delete", async () => {
    const { app, settings } = setup();
    await request(app).get(`${endpoint}/${key}`).expect(200);
    await request(app).post(endpoint).send({ key, value: true }).expect(201);
    await request(app).patch(`${endpoint}/${key}`).send({ value: false }).expect(200);
    await request(app).delete(`${endpoint}/${key}`).expect(204);
    expect(settings.getByKey).toHaveBeenCalledWith(key);
    expect(settings.create).toHaveBeenCalledOnce();
    expect(settings.update).toHaveBeenCalledOnce();
    expect(settings.delete).toHaveBeenCalledWith(key);
  });
  it("rejects isPublic and role mass assignment", async () => {
    const { app, settings } = setup();
    await request(app).post(endpoint).send({ key, value: true, isPublic: true }).expect(400);
    await request(app).patch(`${endpoint}/${key}`).send({ value: true, role: "ADMIN" }).expect(400);
    expect(settings.create).not.toHaveBeenCalled();
    expect(settings.update).not.toHaveBeenCalled();
  });
  it("rejects invalid pagination and key", async () => {
    const { app, settings } = setup();
    await request(app).get(`${endpoint}?limit=101`).expect(400);
    await request(app).get(`${endpoint}/invalid`).expect(400);
    expect(settings.listPage).not.toHaveBeenCalled();
    expect(settings.getByKey).not.toHaveBeenCalled();
  });
  it("rejects a non-JSON mutation", async () => {
    const { app, settings } = setup();
    await request(app).post(endpoint).type("text").send("invalid").expect(415);
    expect(settings.create).not.toHaveBeenCalled();
  });
  it("rejects rate-limited mutations", async () => {
    const { app, settings, limit } = setup();
    limit.mockResolvedValue(20);
    const res = await request(app).delete(`${endpoint}/${key}`).expect(429);
    expect(res.headers["retry-after"]).toBe("20");
    expect(settings.delete).not.toHaveBeenCalled();
  });
  it("fails closed when the limiter is unavailable", async () => {
    const { app, settings, limit } = setup();
    limit.mockRejectedValue(
      new AppError("Service temporarily unavailable", 503, "SERVICE_UNAVAILABLE"),
    );
    await request(app).delete(`${endpoint}/${key}`).expect(503);
    expect(settings.delete).not.toHaveBeenCalled();
  });
  it("denies empty permission requirements", async () => {
    const { context } = setup();
    const app = express();
    app.get(
      "/",
      (_req, res, next) => {
        res.locals.auth = context;
        next();
      },
      requirePermissions(),
      (_req, res) => {
        res.sendStatus(200);
      },
    );
    app.use(errorMiddleware);
    await request(app).get("/").expect(403);
  });
});
