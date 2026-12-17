import { describe, expect, it, vi } from "vitest";
import type { Prisma } from "../../src/generated/prisma/client.js";
import { resolvePublicLegalInTransaction } from "../../src/modules/site-configuration/public-site.repository.js";

vi.mock("../../src/lib/prisma.js", () => ({ prisma: {} }));

function transactionFixture(row: unknown) {
  const fixture = {
    systemSetting: { findUnique: vi.fn(async () => row) },
    page: { findMany: vi.fn(async () => []) },
    menu: { findMany: vi.fn(async () => []) },
    mediaReference: { findFirst: vi.fn(async () => null) },
  };
  return { fixture, tx: fixture as unknown as Prisma.TransactionClient };
}

describe("narrow public legal read", () => {
  it("does not query pages, navigation, or branding when legal configuration is absent", async () => {
    const { fixture, tx } = transactionFixture(null);
    expect(await resolvePublicLegalInTransaction(tx, "en")).toBeNull();
    expect(fixture.systemSetting.findUnique).toHaveBeenCalledOnce();
    expect(fixture.page.findMany).not.toHaveBeenCalled();
    expect(fixture.menu.findMany).not.toHaveBeenCalled();
    expect(fixture.mediaReference.findFirst).not.toHaveBeenCalled();
  });

  it("restricts reads to configured published legal pages and disables missing notices", async () => {
    const id = "550e8400-e29b-41d4-a716-446655440000";
    const { fixture, tx } = transactionFixture({
      isPublic: false,
      value: {
        version: 1,
        configuration: {
          pages: {
            privacyPolicy: id,
            cookiePolicy: id,
            termsOfUse: null,
            dataProtectionNotice: null,
          },
          availableCategories: { preferences: true, analytics: true, marketing: false },
        },
      },
    });
    const result = await resolvePublicLegalInTransaction(tx, "tr");
    expect(result?.links).toEqual([]);
    expect(result?.availableCategories.analytics).toBe(false);
    expect(fixture.page.findMany).toHaveBeenCalledOnce();
    expect(fixture.page.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: { in: [id] }, status: "PUBLISHED", publishedAt: { not: null } },
      }),
    );
    expect(fixture.menu.findMany).not.toHaveBeenCalled();
    expect(fixture.mediaReference.findFirst).not.toHaveBeenCalled();
  });
});
