// @vitest-environment jsdom
import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type {
  PublicLocalizedSiteSettings,
  PublicNavigationEntry,
  PublicSiteLegal,
} from "@corporate-web/contracts";
import { SiteHeader, SiteFooter } from "../../src/components/layout/site-shell";
import { SiteNavigation } from "../../src/features/site-configuration/components/SiteNavigation";

vi.mock("next/link", () => ({
  default: ({
    href,
    children,
    className,
  }: {
    href: string;
    children: React.ReactNode;
    className?: string;
  }) => (
    <a href={href} className={className}>
      {children}
    </a>
  ),
}));
vi.mock("../../src/components/layout/language-switcher", () => ({
  LanguageSwitcher: () => <span>Language fixture</span>,
}));
vi.mock("../../src/features/site-configuration/components/CookiePreferences", () => ({
  CookiePreferences: () => <span>Consent fixture</span>,
}));
const entries: PublicNavigationEntry[] = [
  { id: "home", parentId: null, kind: "INTERNAL", label: "Home", href: "/en", openInNewTab: false },
  {
    id: "company",
    parentId: null,
    kind: "GROUP",
    label: "Company",
    href: null,
    openInNewTab: false,
  },
  {
    id: "about",
    parentId: "company",
    kind: "INTERNAL",
    label: "About",
    href: "/en/about",
    openInNewTab: false,
  },
  {
    id: "outside",
    parentId: null,
    kind: "EXTERNAL",
    label: "External",
    href: "https://example.com",
    openInNewTab: true,
  },
];
const settings: PublicLocalizedSiteSettings = {
  siteName: "Example",
  description: null,
  branding: { theme: "system", primaryColor: null, hasLogo: false, hasFavicon: false },
  company: {
    legalName: "Example Ltd",
    email: "info@example.com",
    phone: null,
    address: "Istanbul",
    socialLinks: [{ platform: "linkedin", url: "https://www.linkedin.com/" }],
  },
};
const legal: PublicSiteLegal = {
  policyVersion: "v1-" + "a".repeat(64),
  availableCategories: { preferences: false, analytics: false, marketing: false },
  links: [{ kind: "privacyPolicy", href: "/en/privacy-policy" }],
};
afterEach(cleanup);
describe("Public site shell", () => {
  it("omits an empty navigation instead of inventing entries", () => {
    render(<SiteNavigation entries={[]} label="Content" />);
    expect(screen.queryByRole("navigation")).toBeNull();
  });
  it("preserves resolved order and native group disclosure", () => {
    const { container } = render(
      <SiteNavigation entries={entries} label="Content" variant="header" />,
    );
    const root = container.querySelector(".site-nav-root");
    expect(Array.from(root?.children ?? []).map((item) => item.textContent)).toEqual([
      "Home",
      "CompanyAbout",
      "External",
    ]);
    const details = container.querySelector("details");
    expect(details?.open).toBe(false);
    expect(details?.querySelector("summary")?.textContent).toBe("Company");
    expect(details?.querySelector('a[href="/en/about"]')).not.toBeNull();
  });
  it("keeps external new-tab links isolated", () => {
    render(<SiteNavigation entries={entries} label="Content" />);
    const link = screen.getByRole("link", { name: "External" });
    expect(link.getAttribute("target")).toBe("_blank");
    expect(link.getAttribute("rel")).toBe("noopener noreferrer");
  });
  it("renders one localized header with skip link and both configured menus", () => {
    render(
      <SiteHeader locale="tr" settings={settings} header={entries} utility={entries.slice(0, 1)} />,
    );
    expect(screen.getByRole("link", { name: "İçeriğe geç" }).getAttribute("href")).toBe(
      "#site-content",
    );
    expect(screen.getByRole("link", { name: "Example" }).getAttribute("href")).toBe("/tr");
    expect(screen.getByRole("navigation", { name: "İçerik" })).toBeTruthy();
    expect(screen.getByRole("navigation", { name: "Yardımcı menü" })).toBeTruthy();
  });
  it("preserves footer legal links, company data and consent composition", () => {
    render(<SiteFooter locale="en" settings={settings} entries={entries} legal={legal} />);
    const footer = screen.getByRole("contentinfo");
    expect(within(footer).getByText("Example Ltd")).toBeTruthy();
    expect(within(footer).getByRole("link", { name: "Privacy policy" }).getAttribute("href")).toBe(
      "/en/privacy-policy",
    );
    expect(within(footer).getByRole("link", { name: "LinkedIn" }).getAttribute("rel")).toBe(
      "noopener noreferrer",
    );
    expect(within(footer).getByText("Consent fixture")).toBeTruthy();
  });
  it("does not manufacture consent or legal links for missing configuration", () => {
    render(<SiteFooter locale="tr" settings={null} entries={[]} legal={null} />);
    expect(screen.queryByText("Consent fixture")).toBeNull();
    expect(screen.queryByRole("navigation", { name: "Hukuki metinler" })).toBeNull();
  });
});
