import { randomUUID } from "node:crypto";
import express from "express";
import request from "supertest";
import { describe, it, expect, vi } from "vitest";
import {
  createSiteConfigurationRouter,
  type SiteConfigurationRouteDependencies,
} from "../../src/routes/site-configuration.routes.js";
import { errorMiddleware } from "../../src/middlewares/error.middleware.js";
import { authenticationRequired } from "../../src/services/session-management.service.js";
import { AppError } from "../../src/utils/app-error.js";
import type { SiteConfiguration } from "@corporate-web/contracts";
const endpoint = "/api/v1/admin/site-configuration";
const configuration: SiteConfiguration = {
  general: { siteName: { en: "Fixture", tr: "Deneme" }, description: null },
  branding: { logoMediaId: null, faviconMediaId: null, theme: "system", primaryColor: null },
  company: { legalName: null, email: null, phone: null, address: null, socialLinks: [] },
};
function setup(role: "ADMIN" | "EDITOR" | "AUTHOR" = "ADMIN") {
  const user = { id: randomUUID(), email: "user@example.invalid", displayName: "Test", role };
  const auth = {
    authenticate: vi
      .fn<SiteConfigurationRouteDependencies["auth"]["authenticate"]>()
      .mockResolvedValue({
        user,
        claims: {
          userId: user.id,
          sessionId: randomUUID(),
          tokenId: randomUUID(),
          issuedAt: 1,
          expiresAt: 9999999999,
        },
      }),
  };
  const read = vi
    .fn<SiteConfigurationRouteDependencies["read"]>()
    .mockResolvedValue({ version: 0, configuration: null });
  const replace = vi
    .fn<SiteConfigurationRouteDependencies["replace"]>()
    .mockResolvedValue({ version: 1, configuration });
  const limit = vi.fn<SiteConfigurationRouteDependencies["limit"]>().mockResolvedValue(0);
  const app = express();
  app.use(express.json());
  app.use("/api/v1", createSiteConfigurationRouter({ auth, read, replace, limit }));
  app.use(errorMiddleware);
  return { app, auth, read, replace, limit };
}
describe("Site configuration HTTP", () => {
  it("requires authentication", async () => {
    const { app, auth, read } = setup();
    auth.authenticate.mockRejectedValue(authenticationRequired());
    await request(app).get(endpoint).expect(401);
    expect(read).not.toHaveBeenCalled();
  });
  it.each(["EDITOR", "AUTHOR"] as const)("denies %s", async (role) => {
    const { app, read, replace } = setup(role);
    await request(app).get(endpoint).expect(403);
    await request(app).put(endpoint).send({ expectedVersion: 0, configuration }).expect(403);
    expect(read).not.toHaveBeenCalled();
    expect(replace).not.toHaveBeenCalled();
  });
  it("returns unconfigured state with no-store", async () => {
    const { app } = setup();
    const result = await request(app).get(endpoint).expect(200);
    expect(result.body).toEqual({ success: true, data: { version: 0, configuration: null } });
    expect(result.headers["cache-control"]).toBe("private, no-store");
  });
  it("validates writes", async () => {
    const { app, replace } = setup();
    await request(app).put(endpoint).send({ expectedVersion: -1, configuration }).expect(400);
    expect(replace).not.toHaveBeenCalled();
  });
  it("replaces configuration", async () => {
    const { app, replace } = setup();
    const result = await request(app)
      .put(endpoint)
      .send({ expectedVersion: 0, configuration })
      .expect(200);
    expect(result.body.data.version).toBe(1);
    expect(replace).toHaveBeenCalledWith({ expectedVersion: 0, configuration });
  });
  it("preserves conflicts", async () => {
    const { app, replace } = setup();
    replace.mockRejectedValue(new AppError("Conflict", 409, "SITE_CONFIGURATION_VERSION_CONFLICT"));
    await request(app).put(endpoint).send({ expectedVersion: 0, configuration }).expect(409);
  });
  it("requires JSON", async () => {
    const { app, replace } = setup();
    await request(app).put(endpoint).type("text").send("invalid").expect(415);
    expect(replace).not.toHaveBeenCalled();
  });
});
