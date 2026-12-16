import express from "express";
import request from "supertest";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { createPublicSiteRouter } from "../../src/routes/public-site.routes.js";
import { errorMiddleware } from "../../src/middlewares/error.middleware.js";
import { AppError } from "../../src/utils/app-error.js";
import { consumePublicSiteRequests } from "../../src/lib/login-rate-limit.js";
import {
  resolvePublicSite,
  readPublicBranding,
} from "../../src/modules/site-configuration/public-site.repository.js";
import type * as rateLimit from "../../src/lib/login-rate-limit.js";
vi.mock("../../src/modules/site-configuration/public-site.repository.js", () => ({
  resolvePublicSite: vi.fn(),
  readPublicBranding: vi.fn(),
}));
vi.mock("../../src/lib/login-rate-limit.js", async (importOriginal) => ({
  ...(await importOriginal<typeof rateLimit>()),
  consumePublicSiteRequests: vi.fn(async () => 0),
}));
const app = express();
app.use("/api/v1", createPublicSiteRouter());
app.use(errorMiddleware);
beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(consumePublicSiteRequests).mockResolvedValue(0);
});
describe("Public site HTTP", () => {
  it("rejects unknown locales", async () => {
    await request(app).get("/api/v1/public/site-configuration/fr").expect(404);
    expect(resolvePublicSite).not.toHaveBeenCalled();
  });
  it("returns localized data without caching", async () => {
    const data = {
      locale: "tr" as const,
      settings: null,
      menus: { HEADER: [], FOOTER: [], UTILITY: [] },
      legal: null,
    };
    vi.mocked(resolvePublicSite).mockResolvedValue(data);
    const r = await request(app).get("/api/v1/public/site-configuration/tr").expect(200);
    expect(r.body).toEqual({ success: true, data });
    expect(r.headers["cache-control"]).toBe("no-store");
  });
  it("rejects arbitrary branding selectors", async () => {
    await request(app).get("/api/v1/public/branding/123").expect(404);
    expect(readPublicBranding).not.toHaveBeenCalled();
  });
  it("returns only role-authorized bytes with no-store", async () => {
    vi.mocked(readPublicBranding).mockResolvedValue(Buffer.from("fixture"));
    const r = await request(app).get("/api/v1/public/branding/logo").expect(200);
    expect(r.headers["content-type"]).toContain("image/webp");
    expect(r.headers["cache-control"]).toBe("private, no-store, max-age=0");
    expect(readPublicBranding).toHaveBeenCalledWith("logo");
  });
  it("preserves missing branding 404", async () => {
    vi.mocked(readPublicBranding).mockRejectedValue(new AppError("Missing", 404, "NOT_FOUND"));
    await request(app).get("/api/v1/public/branding/favicon").expect(404);
  });
});
