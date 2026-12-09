import assert from "node:assert/strict";
import { test, after } from "node:test";
import {
  localizedPath,
  localizedUrl,
  pageDescription,
  buildPublicPageMetadata,
} from "../../src/features/pages/utils/page-metadata.ts";

const previousOrigin = process.env.SITE_ORIGIN;
process.env.SITE_ORIGIN = "https://example.com";

after(() => {
  if (previousOrigin === undefined) {
    delete process.env.SITE_ORIGIN;
  } else {
    process.env.SITE_ORIGIN = previousOrigin;
  }
});

const page = {
  locale: "tr",
  title: "Hakkımızda",
  slug: "hakkimizda",
  body: "Şirketimizi daha yakından tanıyın.",
  seoTitle: "Hakkımızda - Corporate Web",
  seoDescription: "Şirketimiz hakkında bilgiler.",
  publishedAt: "2026-01-01T00:00:00.000Z",
  blocks: [],
  alternates: {
    en: "about-us",
    tr: "hakkimizda",
  },
};

test("creates locale-prefixed paths", () => {
  assert.equal(localizedPath("en", "about-us"), "/en/about-us");
  assert.equal(localizedPath("tr", "hakkimizda"), "/tr/hakkimizda");
});

test("uses the configured site origin", () => {
  assert.equal(localizedUrl("tr", "hakkimizda"), "https://example.com/tr/hakkimizda");
});

test("uses explicit localized SEO fields", () => {
  const metadata = buildPublicPageMetadata(page);

  assert.deepEqual(metadata.title, {
    absolute: page.seoTitle,
  });
  assert.equal(metadata.description, page.seoDescription);
});

test("falls back to the same-language title and body", () => {
  const metadata = buildPublicPageMetadata({
    ...page,
    seoTitle: null,
    seoDescription: null,
  });

  assert.deepEqual(metadata.title, {
    absolute: page.title,
  });
  assert.equal(metadata.description, page.body);
});

test("normalizes description whitespace", () => {
  assert.equal(
    pageDescription({
      seoDescription: null,
      body: "  Türkçe\n\n  içerik  ",
    }),
    "Türkçe içerik",
  );
});

test("truncates descriptions without splitting Unicode characters", () => {
  const description = pageDescription({
    seoDescription: null,
    body: "😀".repeat(200),
  });

  assert.equal(Array.from(description).length, 160);
  assert.equal(description, "😀".repeat(159) + "…");
});

test("creates self-referencing canonical URLs", () => {
  assert.equal(
    buildPublicPageMetadata(page).alternates.canonical,
    "https://example.com/tr/hakkimizda",
  );

  assert.equal(
    buildPublicPageMetadata({
      ...page,
      locale: "en",
      slug: "about-us",
    }).alternates.canonical,
    "https://example.com/en/about-us",
  );
});

test("creates reciprocal locale alternates", () => {
  assert.deepEqual(buildPublicPageMetadata(page).alternates.languages, {
    en: "https://example.com/en/about-us",
    tr: "https://example.com/tr/hakkimizda",
    "x-default": "https://example.com/en/about-us",
  });
});

test("omits unavailable Turkish alternates", () => {
  const metadata = buildPublicPageMetadata({
    ...page,
    locale: "en",
    slug: "about-us",
    alternates: {
      en: "about-us",
      tr: null,
    },
  });

  assert.equal(metadata.alternates.languages.tr, undefined);
  assert.deepEqual(metadata.openGraph.alternateLocale, []);
});

test("omits x-default when English is unavailable", () => {
  const metadata = buildPublicPageMetadata({
    ...page,
    alternates: {
      en: null,
      tr: "hakkimizda",
    },
  });

  assert.equal(metadata.alternates.languages["x-default"], undefined);
});

test("creates localized Open Graph metadata", () => {
  const metadata = buildPublicPageMetadata(page);

  assert.equal(metadata.openGraph.locale, "tr_TR");
  assert.deepEqual(metadata.openGraph.alternateLocale, ["en_US"]);
  assert.equal(metadata.openGraph.url, "https://example.com/tr/hakkimizda");
});

test("rejects unsafe or malformed site origins", () => {
  try {
    for (const origin of [
      "javascript:alert(1)",
      "https://user:password@example.com",
      "https://example.com/path",
      "https://example.com?query=1",
    ]) {
      process.env.SITE_ORIGIN = origin;

      assert.throws(() => localizedUrl("en", "about-us"));
    }
  } finally {
    process.env.SITE_ORIGIN = "https://example.com";
  }
});
