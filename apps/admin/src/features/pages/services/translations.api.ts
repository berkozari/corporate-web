import { z } from "zod";
import {
  pageIdParamsSchema,
  pageTranslationParamsSchema,
  pageTranslationInputSchema,
  pageTranslationResponseSchema,
  pageTranslationListResponseSchema,
  type PageTranslationInput,
  type TranslationLocale,
} from "@corporate-web/contracts";
import { authenticatedRequest } from "@/services/api/authenticated-api";
import { pageKeys } from "./pages.api";

function base(id: string) {
  return `/admin/pages/${pageIdParamsSchema.parse({ id }).id}/translations`;
}

function detail(id: string, locale: TranslationLocale) {
  const params = pageTranslationParamsSchema.parse({ id, locale });
  return `${base(params.id)}/${params.locale}`;
}

export const translationKeys = {
  list: (scope: string, pageId: string) =>
    [...pageKeys.root(scope), "translations", pageId] as const,
};

export function listTranslations(id: string, signal: AbortSignal) {
  return authenticatedRequest(base(id), pageTranslationListResponseSchema, { signal });
}

export function createTranslation(
  id: string,
  locale: TranslationLocale,
  input: PageTranslationInput,
) {
  return authenticatedRequest(detail(id, locale), pageTranslationResponseSchema, {
    method: "POST",
    data: pageTranslationInputSchema.parse(input),
  });
}

export function replaceTranslation(
  id: string,
  locale: TranslationLocale,
  input: PageTranslationInput,
) {
  return authenticatedRequest(detail(id, locale), pageTranslationResponseSchema, {
    method: "PUT",
    data: pageTranslationInputSchema.parse(input),
  });
}

export function deleteTranslation(id: string, locale: TranslationLocale) {
  return authenticatedRequest(detail(id, locale), z.undefined(), { method: "DELETE" });
}
