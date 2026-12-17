// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, it, expect, vi } from "vitest";
import type { PublicSiteLegal } from "@corporate-web/contracts";
import { CookiePreferences } from "../../src/features/site-configuration/components/CookiePreferences";
vi.mock("next/navigation", () => ({ usePathname: () => "/en" }));
const policy: PublicSiteLegal = {
  policyVersion: `v1-${"a".repeat(64)}`,
  availableCategories: { preferences: true, analytics: true, marketing: false },
  links: [],
};
const clear = () => {
  document.cookie = "corporate_web_consent=; Path=/; Max-Age=0";
};
beforeEach(clear);
afterEach(() => {
  cleanup();
  clear();
});
describe("Cookie preferences", () => {
  it("defaults optional categories to off and rejects optional", () => {
    render(<CookiePreferences legal={policy} locale="en" />);
    expect((screen.getByLabelText("Analytics") as HTMLInputElement).checked).toBe(false);
    fireEvent.click(screen.getByRole("button", { name: "Reject optional" }));
    expect(document.cookie).toContain("corporate_web_consent=");
    expect(screen.getByRole("button", { name: "Cookie preferences" })).toBeTruthy();
  });
  it("does not accept unavailable categories and reopens preferences", () => {
    render(<CookiePreferences legal={policy} locale="en" />);
    expect((screen.getByLabelText("Marketing") as HTMLInputElement).disabled).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "Accept all" }));
    fireEvent.click(screen.getByRole("button", { name: "Cookie preferences" }));
    expect((screen.getByLabelText("Analytics") as HTMLInputElement).checked).toBe(true);
    expect((screen.getByLabelText("Marketing") as HTMLInputElement).checked).toBe(false);
  });
  it("restores keyboard focus after save, open and cancel", () => {
    render(<CookiePreferences legal={policy} locale="en" />);
    fireEvent.click(screen.getByRole("button", { name: "Reject optional" }));
    const trigger = screen.getByRole("button", { name: "Cookie preferences" });
    expect(document.activeElement).toBe(trigger);
    fireEvent.click(trigger);
    expect(document.activeElement).toBe(
      screen.getByRole("heading", { name: "Cookie preferences" }),
    );
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Cookie preferences" }));
    expect(screen.queryByRole("heading", { name: "Cookie preferences" })).toBeNull();
  });
  it("does not steal focus when preferences first render", () => {
    render(<CookiePreferences legal={policy} locale="en" />);
    expect(document.activeElement).toBe(document.body);
  });
  it("requires a fresh decision after policy identity changes", () => {
    const { rerender } = render(
      <CookiePreferences key={policy.policyVersion} legal={policy} locale="en" />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Accept all" }));
    const next = { ...policy, policyVersion: `v1-${"b".repeat(64)}` };
    rerender(<CookiePreferences key={next.policyVersion} legal={next} locale="en" />);
    expect((screen.getByLabelText("Analytics") as HTMLInputElement).checked).toBe(false);
  });
});
