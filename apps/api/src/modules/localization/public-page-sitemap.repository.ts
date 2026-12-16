import {
  publicPageSitemapResponseSchema,
  type PublicPageSitemapEntry,
} from "@corporate-web/contracts";
import type { PrismaClient } from "../../generated/prisma/client.js";
import { AppError } from "../../utils/app-error.js";
import { publicPageInclude, resolvePublicVariant } from "./public-page.repository.js";

// A bounded, consistent snapshot. No page bodies, IDs or draft fields leave this service.
export async function listPublicPageSitemap(db: PrismaClient): Promise<PublicPageSitemapEntry[]> {
  return db.$transaction(
    async (tx) => {
      const pages = await tx.page.findMany({
        where: { status: "PUBLISHED", publishedAt: { not: null } },
        orderBy: { id: "asc" },
        take: 201,
        include: publicPageInclude,
      });
      if (pages.length > 200)
        throw new AppError("Sitemap capacity exceeded", 503, "SERVICE_UNAVAILABLE");
      const entries: PublicPageSitemapEntry[] = [];
      for (const page of pages) {
        const en = resolvePublicVariant(page, "en");
        const tr = resolvePublicVariant(page, "tr");
        if (en || tr) entries.push({ en: en?.slug ?? null, tr: tr?.slug ?? null });
      }
      return publicPageSitemapResponseSchema.parse({ success: true, data: entries }).data;
    },
    { isolationLevel: "RepeatableRead", timeout: 10000 },
  );
}
