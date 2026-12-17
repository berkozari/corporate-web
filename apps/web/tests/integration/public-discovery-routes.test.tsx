// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ReactNode } from "react";
import BlogList, { generateMetadata as blogMetadata } from "@/app/[locale]/blog/page";
import Careers, { generateMetadata as careerMetadata } from "@/app/[locale]/careers/openings/page";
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
const date = "2026-01-01T00:00:00.000Z";
const id = "550e8400-e29b-41d4-a716-446655440000";
const card = {
  id,
  locale: "tr",
  slug: "fixture-article",
  title: "Türkçe makale",
  excerpt: "Fixture excerpt",
  publishedAt: date,
  isFeatured: false,
  coverMediaId: null,
  author: { displayName: "Fixture Author", slug: "fixture-author", photoMediaId: null },
  categories: [],
  tags: [],
};
const job = {
  id,
  locale: "tr",
  slug: "fixture-job",
  title: "Türkçe ilan",
  alternateSlug: "english-job",
  department: "Engineering",
  location: "Remote",
  summary: "Fixture summary",
  employmentType: "FULL_TIME",
  workplaceType: "REMOTE",
  publishedAt: date,
  applicationDeadline: null,
};
const props = (locale = "tr", searchParams: Record<string, string> = {}) => ({
  params: Promise.resolve({ locale }),
  searchParams: Promise.resolve(searchParams),
});
const blogResult = (locale = "tr") => ({
  success: true,
  data: { items: [{ ...card, locale }], page: 1, limit: 10, hasNext: false },
});
const careerResult = (locale = "tr") => ({
  success: true,
  data: [{ ...job, locale }],
  meta: {
    pagination: {
      page: 1,
      limit: 20,
      total: 1,
      totalPages: 1,
      hasNextPage: false,
      hasPreviousPage: false,
    },
  },
});
const fetchMock = vi.fn<typeof fetch>();
beforeEach(() => {
  vi.stubEnv("CMS_API_ORIGIN", "http://api.example.test:4000");
  vi.stubEnv("SITE_ORIGIN", "https://site.example.test");
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});
describe("Public discovery routes with real API clients", () => {
  it("renders localized blog items and uses uncached upstream fetch", async () => {
    fetchMock.mockResolvedValue(Response.json(blogResult()));
    render(await BlogList(props()));
    expect(screen.getByRole("link", { name: card.title }).getAttribute("href")).toBe(
      "/tr/blog/fixture-article",
    );
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(String(url)).toContain("/api/v1/public/blog?");
    expect(new URL(String(url)).searchParams.get("locale")).toBe("tr");
    expect(init).toMatchObject({ cache: "no-store", redirect: "error" });
  });
  it("does not render blog items from another locale", async () => {
    fetchMock.mockResolvedValue(Response.json(blogResult("en")));
    render(await BlogList(props()));
    expect(screen.getByRole("alert").textContent).toContain("Blog şu anda kullanılamıyor.");
    expect(screen.queryByText(card.title)).toBeNull();
  });
  it("does not fetch invalid blog filters", async () => {
    render(await BlogList(props("en", { page: "0" })));
    expect(screen.getByRole("alert").textContent).toContain("Invalid filter or page.");
    expect(fetchMock).not.toHaveBeenCalled();
  });
  it("renders localized career items and forwards validated filters", async () => {
    fetchMock.mockResolvedValue(Response.json(careerResult()));
    render(await Careers(props("tr", { workplaceType: "REMOTE" })));
    expect(screen.getByRole("link", { name: job.title }).getAttribute("href")).toBe(
      "/tr/careers/openings/fixture-job",
    );
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(new URL(String(url)).searchParams.get("workplaceType")).toBe("REMOTE");
    expect(init).toMatchObject({ cache: "no-store", redirect: "error" });
  });
  it("does not render career items from another locale", async () => {
    fetchMock.mockResolvedValue(Response.json(careerResult("en")));
    render(await Careers(props()));
    expect(screen.getByRole("alert").textContent).toContain("İlanlar şu anda alınamıyor.");
    expect(screen.queryByText(job.title)).toBeNull();
  });
  it("does not fetch invalid career filters", async () => {
    render(await Careers(props("en", { workplaceType: "INVALID" })));
    expect(screen.getByRole("alert").textContent).toContain("Invalid filters.");
    expect(fetchMock).not.toHaveBeenCalled();
  });
  it("returns localized canonical metadata and noindex on filtered routes", async () => {
    const blog = await blogMetadata(props("tr", { page: "2" }));
    const career = await careerMetadata(props("en", { workplaceType: "REMOTE" }));
    expect(blog.alternates?.canonical).toBe("https://site.example.test/tr/blog");
    expect(career.alternates?.canonical).toBe("https://site.example.test/en/careers/openings");
    expect(blog.robots).toEqual({ index: false, follow: true });
    expect(career.robots).toEqual({ index: false, follow: true });
  });
  it("rejects unsupported route locales before network access", async () => {
    await expect(BlogList(props("de"))).rejects.toThrow("TEST_NOT_FOUND");
    await expect(Careers(props("de"))).rejects.toThrow("TEST_NOT_FOUND");
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
