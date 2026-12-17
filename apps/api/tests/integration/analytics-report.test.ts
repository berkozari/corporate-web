import { randomUUID } from "node:crypto";
import express from "express";
import request from "supertest";
import { describe, expect, it, vi } from "vitest";
import { analyticsReportResponseSchema } from "@corporate-web/contracts";
import {
  createAnalyticsReportRouter,
  type AnalyticsReportRouteDependencies,
} from "../../src/routes/analytics-report.routes.js";
import { assembleAnalyticsReport } from "../../src/modules/analytics/analytics-report.js";
import { errorMiddleware } from "../../src/middlewares/error.middleware.js";
import { requestLoggerMiddleware } from "../../src/middlewares/request-logger.middleware.js";
import { authenticationRequired } from "../../src/services/session-management.service.js";
const path = "/api/v1/admin/analytics/report";
const filters = { from: "2026-12-15", to: "2026-12-17", locale: "en" as const };
function setup(role: "ADMIN" | "EDITOR" | "AUTHOR" = "ADMIN") {
  const actorId = randomUUID();
  const auth = {
    authenticate: vi
      .fn<AnalyticsReportRouteDependencies["auth"]["authenticate"]>()
      .mockResolvedValue({
        user: { id: actorId, role, email: "fixture@example.invalid", displayName: "Fixture" },
        claims: {
          userId: actorId,
          sessionId: randomUUID(),
          tokenId: randomUUID(),
          issuedAt: 1,
          expiresAt: 9999999999,
        },
      }),
  };
  const report = vi
    .fn<AnalyticsReportRouteDependencies["report"]>()
    .mockImplementation(async (query) =>
      assembleAnalyticsReport(query, [], [], { contacts: 0, applications: 0 }),
    );
  const limit = vi.fn<AnalyticsReportRouteDependencies["limit"]>().mockResolvedValue(0);
  const app = express();
  app.use(requestLoggerMiddleware);
  app.use("/api/v1", createAnalyticsReportRouter({ auth, report, limit }));
  app.use(errorMiddleware);
  return { app, auth, report, limit };
}
describe("analytics reporting API", () => {
  it("returns a strict private report", async () => {
    const { app, report } = setup();
    const response = await request(app).get(path).query(filters).expect(200);
    expect(response.headers["cache-control"]).toBe("private, no-store");
    analyticsReportResponseSchema.parse(response.body);
    expect(report).toHaveBeenCalledWith(filters);
  });
  it("requires authentication", async () => {
    const { app, auth, report } = setup();
    auth.authenticate.mockRejectedValueOnce(authenticationRequired());
    await request(app).get(path).query(filters).expect(401);
    expect(report).not.toHaveBeenCalled();
  });
  it.each(["EDITOR", "AUTHOR"] as const)("denies %s", async (role) => {
    const { app, report, limit } = setup(role);
    await request(app).get(path).query(filters).expect(403);
    expect(report).not.toHaveBeenCalled();
    expect(limit).not.toHaveBeenCalled();
  });
  it.each([
    "from=2026-01-01&to=2026-04-01",
    "from=2026-02-30&to=2026-03-01",
    "from=2026-12-17&to=2026-12-15",
    "from=2026-12-15&to=2026-12-17&locale=xx",
    "from=2026-12-15&to=2026-12-17&unknown=1",
    "from=2026-12-15&from=2026-12-16&to=2026-12-17",
  ])("rejects invalid query %s", async (query) => {
    const { app, report } = setup();
    await request(app).get(`${path}?${query}`).expect(400);
    expect(report).not.toHaveBeenCalled();
  });
  it("enforces rate limit", async () => {
    const { app, report, limit } = setup();
    limit.mockResolvedValueOnce(10);
    await request(app).get(path).query(filters).expect(429);
    expect(report).not.toHaveBeenCalled();
  });
});
