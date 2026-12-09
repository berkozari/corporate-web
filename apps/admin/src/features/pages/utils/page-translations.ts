import {
  pageTranslationInputSchema,
  slugifyPageTitle,
  type PageTranslationData,
} from "@corporate-web/contracts";

export type TranslationValues = {
  title: string;
  slug: string;
  body: string;
  seoTitle: string;
  seoDescription: string;
};

export function translationValues(row: PageTranslationData | null): TranslationValues {
  return {
    title: row?.title ?? "",
    slug: row?.slug ?? "",
    body: row?.body ?? "",
    seoTitle: row?.seoTitle ?? "",
    seoDescription: row?.seoDescription ?? "",
  };
}

export function buildTranslationInput(values: TranslationValues) {
  return pageTranslationInputSchema.parse({
    ...values,
    seoTitle: values.seoTitle.trim() || null,
    seoDescription: values.seoDescription.trim() || null,
  });
}

export function isTranslationDirty(
  row: PageTranslationData | null,
  values: TranslationValues,
): boolean {
  const initial = translationValues(row);

  return (
    initial.title !== values.title ||
    initial.slug !== values.slug ||
    initial.body !== values.body ||
    initial.seoTitle !== values.seoTitle ||
    initial.seoDescription !== values.seoDescription
  );
}

export function changeTranslationTitle(
  values: TranslationValues,
  title: string,
  autoSlug: boolean,
): TranslationValues {
  return {
    ...values,
    title,
    slug: autoSlug ? (title.trim() ? slugifyPageTitle(title) : "") : values.slug,
  };
}
