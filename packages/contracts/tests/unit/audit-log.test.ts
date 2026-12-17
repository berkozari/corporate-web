import { describe, expect, it } from "vitest";
import { auditLogSchema } from "../../src/audit-log.js";
const id = "550e8400-e29b-41d4-a716-446655440000";
const fixture = {
  id,
  requestId: id,
  actorId: id,
  actorRole: "ADMIN",
  permissions: ["pages:update"],
  method: "PATCH",
  routePattern: "/admin/pages/:id",
  resourceId: id,
  statusCode: 200,
  occurredAt: "2026-12-17T09:00:00.000Z",
};
describe("Audit contract", () => {
  it("accepts projected audit metadata", () =>
    expect(auditLogSchema.parse(fixture)).toEqual(fixture));
  it.each([
    { password: "secret" },
    { actorEmail: "private@example.invalid" },
    { body: {} },
    { headers: {} },
    { method: "GET" },
    { statusCode: 403 },
    { permissions: [] },
  ])("rejects unsafe or invalid shape %#", (extra) => {
    expect(auditLogSchema.safeParse({ ...fixture, ...extra }).success).toBe(false);
  });
});
