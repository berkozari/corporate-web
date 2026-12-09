import type { Prisma, PrismaClient } from "../../generated/prisma/client.js";
import type { PageTranslationInput, TranslationLocale } from "@corporate-web/contracts";

type RepositoryErrorKind =
  "PAGE_MISSING" | "TRANSLATION_MISSING" | "TRANSLATION_EXISTS" | "PAGE_STATE_CONFLICT";

export class TranslationRepositoryError extends Error {
  constructor(readonly kind: RepositoryErrorKind) {
    super(kind);
    this.name = "TranslationRepositoryError";
  }
}

export class TranslationRepository {
  constructor(private readonly db: PrismaClient) {}

  async list(pageId: string) {
    const page = await this.db.page.findUnique({
      where: { id: pageId },
      select: {
        translations: {
          orderBy: { locale: "asc" },
        },
      },
    });

    if (!page) {
      throw new TranslationRepositoryError("PAGE_MISSING");
    }

    return page.translations;
  }

  private async withDraft<T>(
    pageId: string,
    actorId: string,
    action: (tx: Prisma.TransactionClient) => Promise<T>,
  ): Promise<T> {
    return this.db.$transaction(
      async (tx) => {
        await tx.$queryRaw`
        SELECT id FROM pages
        WHERE id = ${pageId}::uuid
        FOR UPDATE
      `;

        const page = await tx.page.findUnique({
          where: { id: pageId },
          select: { status: true },
        });

        if (!page) {
          throw new TranslationRepositoryError("PAGE_MISSING");
        }

        if (page.status !== "DRAFT") {
          throw new TranslationRepositoryError("PAGE_STATE_CONFLICT");
        }

        const result = await action(tx);

        await tx.page.update({
          where: { id: pageId },
          data: {
            updatedById: actorId,
            updatedAt: new Date(),
          },
        });

        return result;
      },
      {
        isolationLevel: "ReadCommitted",
        maxWait: 5000,
        timeout: 15000,
      },
    );
  }

  async create(
    pageId: string,
    locale: TranslationLocale,
    input: PageTranslationInput,
    actorId: string,
  ) {
    return this.withDraft(pageId, actorId, async (tx) => {
      const where = {
        pageId_locale: { pageId, locale },
      };

      const existing = await tx.pageTranslation.findUnique({
        where,
      });

      if (existing) {
        throw new TranslationRepositoryError("TRANSLATION_EXISTS");
      }

      return tx.pageTranslation.create({
        data: {
          pageId,
          locale,
          ...input,
        },
      });
    });
  }

  async replace(
    pageId: string,
    locale: TranslationLocale,
    input: PageTranslationInput,
    actorId: string,
  ) {
    return this.withDraft(pageId, actorId, async (tx) => {
      const where = {
        pageId_locale: { pageId, locale },
      };

      const existing = await tx.pageTranslation.findUnique({
        where,
      });

      if (!existing) {
        throw new TranslationRepositoryError("TRANSLATION_MISSING");
      }

      return tx.pageTranslation.update({
        where,
        data: input,
      });
    });
  }

  async remove(pageId: string, locale: TranslationLocale, actorId: string): Promise<void> {
    await this.withDraft(pageId, actorId, async (tx) => {
      const result = await tx.pageTranslation.deleteMany({
        where: {
          pageId,
          locale,
        },
      });

      if (result.count !== 1) {
        throw new TranslationRepositoryError("TRANSLATION_MISSING");
      }
    });
  }
}
