// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ReactNode } from "react";
import type { PublicPageData } from "@corporate-web/contracts";
import {
  PublicPageFrame,
  PublicPageTitle,
  PublicNotice,
} from "../../src/components/layout/public-content";
import { PublicBlock } from "../../src/features/pages/components/PublicBlock";
import { getPublicPage } from "../../src/features/pages/services/public-pages.api";
import LocalizedPage from "../../src/app/[locale]/[slug]/page";

vi.mock("next/link", () => ({
  default: ({
    href,
    children,
    hrefLang,
  }: {
    href: string;
    children: ReactNode;
    hrefLang?: string;
  }) => (
    <a href={href} hrefLang={hrefLang}>
      {children}
    </a>
  ),
}));
vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error("TEST_NOT_FOUND");
  },
}));
vi.mock("next-intl/server", () => ({ getTranslations: async () => (key: string) => key }));
vi.mock("../../src/features/pages/services/public-pages.api", () => ({ getPublicPage: vi.fn() }));

const fixture: PublicPageData = {
  locale: "tr",
  title: "Hakkımızda",
  slug: "hakkimizda",
  body: "Yayımlanmış içerik",
  seoTitle: null,
  seoDescription: null,
  publishedAt: "2026-01-01T00:00:00.000Z",
  blocks: [],
  alternates: { en: null, tr: "hakkimizda" },
};
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("Public content presentation", () => {
  beforeEach(() => {
    vi.stubEnv("SITE_ORIGIN", "https://example.test");
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });
  it("renders a single main landmark and page title", () => {
    render(
      <PublicPageFrame width="reading">
        <PublicPageTitle>Contact</PublicPageTitle>
      </PublicPageFrame>,
    );
    expect(screen.getAllByRole("main")).toHaveLength(1);
    expect(screen.getByRole("main").classList.contains("site-page-reading")).toBe(true);
    expect(screen.getByRole("heading", { level: 1, name: "Contact" })).toBeTruthy();
  });
  it("differentiates empty and error feedback", () => {
    render(
      <>
        <PublicNotice>No results</PublicNotice>
        <PublicNotice tone="error">Unavailable</PublicNotice>
      </>,
    );
    expect(screen.getByRole("status").textContent).toBe("No results");
    expect(screen.getByRole("alert").textContent).toBe("Unavailable");
  });
  it("renders only the published CMS locale returned by the API", async () => {
    vi.mocked(getPublicPage).mockResolvedValue(fixture);
    render(await LocalizedPage({ params: Promise.resolve({ locale: "tr", slug: "hakkimizda" }) }));
    expect(getPublicPage).toHaveBeenCalledWith("tr", "hakkimizda");
    expect(screen.getByRole("heading", { level: 1, name: "Hakkımızda" })).toBeTruthy();
    expect(screen.getByText("Yayımlanmış içerik")).toBeTruthy();
    expect(document.querySelector('a[hreflang="en"]')).toBeNull();
    expect(document.querySelector('a[hreflang="tr"]')?.getAttribute("href")).toBe("/tr/hakkimizda");
  });
  it("does not replace missing public content with an invented page", async () => {
    vi.mocked(getPublicPage).mockResolvedValue(null);
    await expect(
      LocalizedPage({ params: Promise.resolve({ locale: "en", slug: "missing" }) }),
    ).rejects.toThrow("TEST_NOT_FOUND");
  });
  it("keeps rich text headings and literal content safe", () => {
    render(
      <PublicBlock
        content={{
          type: "RICH_TEXT",
          schemaVersion: 1,
          data: {
            sections: [
              { kind: "HEADING_2", text: "Services" },
              { kind: "PARAGRAPH", text: "<script>fixture</script>" },
            ],
          },
        }}
        locale="en"
        slug="services"
      />,
    );
    expect(screen.getByRole("heading", { level: 2, name: "Services" })).toBeTruthy();
    expect(screen.getByText("<script>fixture</script>")).toBeTruthy();
    expect(document.querySelector("script")).toBeNull();
  });
  it("preserves native FAQ disclosure", () => {
    render(
      <PublicBlock
        content={{
          type: "FAQ",
          schemaVersion: 1,
          data: { title: "FAQ", items: [{ question: "Question?", answer: "Answer" }] },
        }}
        locale="en"
        slug="faq"
      />,
    );
    const details = document.querySelector("details");
    expect(details?.querySelector("summary")?.textContent).toBe("Question?");
    expect(details?.open).toBe(false);
  });
  it("keeps CMS image delivery locale and slug scoped", () => {
    const mediaId = "550e8400-e29b-41d4-a716-446655440000";
    render(
      <PublicBlock
        content={{
          type: "IMAGE",
          schemaVersion: 1,
          data: { mediaId, altText: "Fixture image", caption: "Caption" },
        }}
        locale="tr"
        slug="hakkimizda"
      />,
    );
    expect(screen.getByRole("img", { name: "Fixture image" }).getAttribute("src")).toBe(
      `/api/public-media/tr/hakkimizda/${mediaId}`,
    );
    expect(screen.getByText("Caption")).toBeTruthy();
  });
});
