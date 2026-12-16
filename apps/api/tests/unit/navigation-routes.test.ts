import express, { type NextFunction, type Request, type Response } from "express";
import request from "supertest";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ZodError } from "zod";
import { AppError } from "../../src/utils/app-error.js";
import { createNavigationRouter } from "../../src/routes/navigation.routes.js";
import * as repository from "../../src/modules/navigation/navigation.repository.js";
vi.mock("../../src/middlewares/authenticate.middleware.js", () => ({
  createAuthenticateMiddleware: () => (req: Request, res: Response, next: NextFunction) => {
    const role = req.get("x-test-role");
    if (!role) return next(new AppError("Unauthorized", 401, "UNAUTHORIZED"));
    res.locals.testUser = { id: "fixture", role };
    next();
  },
  getAuthentication: (res: Response) => ({ user: res.locals.testUser }),
}));
vi.mock("../../src/repositories/session-management.repository.js", () => ({
  PrismaSessionManagementRepository: class {},
}));
vi.mock("../../src/services/session-management.service.js", () => ({
  SessionManagementService: class {},
}));
vi.mock("../../src/controllers/auth.controller.js", () => ({ enforceLimit: vi.fn() }));
vi.mock("../../src/lib/login-rate-limit.js", () => ({
  consumeJobOpeningManagementRequests: vi.fn(),
}));
vi.mock("../../src/lib/prisma.js", () => ({ prisma: {} }));
vi.mock("../../src/modules/navigation/navigation.repository.js", () => ({
  listNavigationMenus: vi.fn(),
  getNavigationMenu: vi.fn(),
  createNavigationMenu: vi.fn(),
  replaceNavigationMenu: vi.fn(),
}));
const id = "550e8400-e29b-41d4-a716-446655440000";
const base = "/api/v1/admin/navigation/menus";
const fixture = {
  id,
  location: "HEADER" as const,
  name: "Header",
  isEnabled: false,
  version: 0,
  items: [],
};
function app() {
  const app = express();
  app.use(express.json());
  app.use("/api/v1", createNavigationRouter());
  app.use((error: unknown, _req: Request, res: Response, _next: NextFunction) => {
    res
      .status(error instanceof AppError ? error.statusCode : error instanceof ZodError ? 400 : 500)
      .json({ success: false });
  });
  return app;
}
beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(repository.listNavigationMenus).mockResolvedValue([fixture]);
  vi.mocked(repository.getNavigationMenu).mockResolvedValue(fixture);
  vi.mocked(repository.createNavigationMenu).mockResolvedValue(fixture);
  vi.mocked(repository.replaceNavigationMenu).mockResolvedValue({ ...fixture, version: 1 });
});
describe("Navigation HTTP routing with mocked authentication and persistence", () => {
  it("requires authentication", async () => {
    await request(app()).get(base).expect(401);
    expect(repository.listNavigationMenus).not.toHaveBeenCalled();
  });
  it.each(["EDITOR", "AUTHOR"])("denies %s reads and writes", async (role) => {
    await request(app()).get(base).set("x-test-role", role).expect(403);
    await request(app()).put(`${base}/${id}`).set("x-test-role", role).send({}).expect(403);
    expect(repository.replaceNavigationMenu).not.toHaveBeenCalled();
  });
  it("lists private uncached menus", async () => {
    const result = await request(app()).get(base).set("x-test-role", "ADMIN").expect(200);
    expect(result.body).toEqual({ success: true, data: [fixture] });
    expect(result.headers["cache-control"]).toBe("private, no-store");
  });
  it("creates a disabled menu", async () => {
    await request(app())
      .post(base)
      .set("x-test-role", "ADMIN")
      .send({ location: "HEADER", name: "Header" })
      .expect(201);
    expect(repository.createNavigationMenu).toHaveBeenCalledWith(expect.anything(), {
      location: "HEADER",
      name: "Header",
    });
  });
  it("rejects malformed IDs and invalid tree commands", async () => {
    await request(app()).get(`${base}/bad`).set("x-test-role", "ADMIN").expect(400);
    await request(app())
      .put(`${base}/${id}`)
      .set("x-test-role", "ADMIN")
      .send({ version: -1, name: "Header", isEnabled: false, items: [] })
      .expect(400);
    expect(repository.replaceNavigationMenu).not.toHaveBeenCalled();
  });
  it("returns the updated version", async () => {
    const result = await request(app())
      .put(`${base}/${id}`)
      .set("x-test-role", "ADMIN")
      .send({ version: 0, name: "Header", isEnabled: false, items: [] })
      .expect(200);
    expect(result.body.data.version).toBe(1);
  });
  it("preserves version conflict status", async () => {
    vi.mocked(repository.replaceNavigationMenu).mockRejectedValue(
      new AppError("Conflict", 409, "NAVIGATION_VERSION_CONFLICT"),
    );
    await request(app())
      .put(`${base}/${id}`)
      .set("x-test-role", "ADMIN")
      .send({ version: 0, name: "Header", isEnabled: false, items: [] })
      .expect(409);
  });
});
