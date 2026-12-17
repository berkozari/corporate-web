import express from "express";
import request from "supertest";
import { describe, expect, it, vi } from "vitest";
import { createSiteConsentRecord, type PublicSiteLegal } from "@corporate-web/contracts";
import { createPublicAnalyticsRouter } from "../../src/routes/public-analytics.routes.js";
import type { AnalyticsDependencies } from "../../src/modules/analytics/analytics.service.js";
import { errorMiddleware } from "../../src/middlewares/error.middleware.js";
const path = "/api/v1/public/analytics/events";
const available = { preferences: false, analytics: true, marketing: false };
const version = `v1-${"a".repeat(64)}`;
const event = {
  id: "12345678-1234-4123-8123-123456789abc",
  kind: "PAGE_VIEW",
  locale: "en",
  pageCategory: "HOME",
  referrer: "DIRECT",
};
function setup() {
  const legal: PublicSiteLegal = {
    policyVersion: version,
    availableCategories: available,
    links: [],
  };
  const deps = {
    legal: vi.fn<AnalyticsDependencies["legal"]>().mockResolvedValue(legal),
    content: vi.fn<AnalyticsDependencies["content"]>().mockResolvedValue(null),
    write: vi.fn<AnalyticsDependencies["write"]>().mockResolvedValue(undefined),
  };
  const limit = vi.fn<(ip: string) => Promise<number>>().mockResolvedValue(0);
  const app = express();
  app.use("/api/v1", createPublicAnalyticsRouter(deps, limit));
  app.use(errorMiddleware);
  const consent = createSiteConsentRecord(version, available, available, Date.now());
  return { app, deps, limit, consent };
}
describe("public analytics", () => {
  it("accepts consent and passes only typed event metadata", async () => {
    const { app, deps, consent } = setup();
    await request(app).post(path).send({ event, consent }).expect(204);
    expect(deps.write).toHaveBeenCalledWith(event, null);
  });
  it("rejects denied, stale, or missing consent", async () => {
    const { app, deps, consent } = setup();
    await request(app)
      .post(path)
      .send({ event, consent: { ...consent, analytics: false } })
      .expect(403);
    await request(app)
      .post(path)
      .send({ event, consent: { ...consent, policyVersion: `v1-${"b".repeat(64)}` } })
      .expect(403);
    await request(app).post(path).send({ event }).expect(400);
    expect(deps.write).not.toHaveBeenCalled();
  });
  it("rejects unpublished content", async () => {
    const { app, deps, consent } = setup();
    await request(app)
      .post(path)
      .send({ event: { ...event, pageCategory: "CMS_PAGE", slug: "missing" }, consent })
      .expect(404);
    expect(deps.write).not.toHaveBeenCalled();
  });
  it("rejects raw referrers, PII and query strings", async () => {
    const { app, deps, consent } = setup();
    await request(app)
      .post(path)
      .send({ event: { ...event, email: "secret@example.invalid" }, consent })
      .expect(400);
    await request(app)
      .post(path)
      .send({ event: { ...event, referrer: "https://example.invalid/?secret=1" }, consent })
      .expect(400);
    await request(app).post(`${path}?x=1`).send({ event, consent }).expect(400);
    expect(deps.write).not.toHaveBeenCalled();
  });
  it("limits before persistence", async () => {
    const { app, deps, limit, consent } = setup();
    limit.mockResolvedValueOnce(10);
    await request(app).post(path).send({ event, consent }).expect(429);
    expect(deps.write).not.toHaveBeenCalled();
  });
  it("rejects when current policy disables analytics", async () => {
    const { app, deps, consent } = setup();
    deps.legal.mockResolvedValueOnce(null);
    await request(app).post(path).send({ event, consent }).expect(403);
    expect(deps.write).not.toHaveBeenCalled();
  });
});
