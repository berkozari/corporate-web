import {
  pageIdSchema,
  pageTranslationInputSchema,
  translationLocaleSchema,
} from "@corporate-web/contracts";
import { Prisma } from "../../generated/prisma/client.js";
import { AppError } from "../../utils/app-error.js";
import {
  type TranslationRepository,
  TranslationRepositoryError,
} from "./translation.repository.js";

function mapError(error: unknown): never {
  if (error instanceof TranslationRepositoryError) {
    switch (error.kind) {
      case "PAGE_MISSING":
        throw new AppError("Page not found", 404, "NOT_FOUND");

      case "TRANSLATION_MISSING":
        throw new AppError("Translation not found", 404, "TRANSLATION_NOT_FOUND");

      case "TRANSLATION_EXISTS":
        throw new AppError("Translation already exists", 409, "TRANSLATION_EXISTS");

      case "PAGE_STATE_CONFLICT":
        throw new AppError("Only draft pages can be changed", 409, "PAGE_STATE_CONFLICT");
    }
  }

  if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
    throw new AppError("Localized slug already exists", 409, "TRANSLATION_SLUG_CONFLICT");
  }

  throw error;
}

export class TranslationService {
  constructor(private readonly repository: TranslationRepository) {}

  async list(pageId: string) {
    try {
      return await this.repository.list(pageIdSchema.parse(pageId));
    } catch (error) {
      mapError(error);
    }
  }

  async get(pageId: string, locale: string) {
    const target = translationLocaleSchema.parse(locale);
    const translations = await this.list(pageId);
    const translation = translations.find((item) => item.locale === target);

    if (!translation) {
      throw new AppError("Translation not found", 404, "TRANSLATION_NOT_FOUND");
    }

    return translation;
  }

  async create(pageId: string, locale: string, input: unknown, actorId: string) {
    try {
      return await this.repository.create(
        pageIdSchema.parse(pageId),
        translationLocaleSchema.parse(locale),
        pageTranslationInputSchema.parse(input),
        pageIdSchema.parse(actorId),
      );
    } catch (error) {
      mapError(error);
    }
  }

  async replace(pageId: string, locale: string, input: unknown, actorId: string) {
    try {
      return await this.repository.replace(
        pageIdSchema.parse(pageId),
        translationLocaleSchema.parse(locale),
        pageTranslationInputSchema.parse(input),
        pageIdSchema.parse(actorId),
      );
    } catch (error) {
      mapError(error);
    }
  }

  async remove(pageId: string, locale: string, actorId: string): Promise<void> {
    try {
      await this.repository.remove(
        pageIdSchema.parse(pageId),
        translationLocaleSchema.parse(locale),
        pageIdSchema.parse(actorId),
      );
    } catch (error) {
      mapError(error);
    }
  }
}
