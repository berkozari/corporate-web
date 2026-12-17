// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PreviewPanel } from "@/app/[locale]/preview/draft/PreviewPanel";
const token = "a".repeat(43);
const preview = (locale = "tr", expiresAt = new Date(Date.now() + 60000).toISOString()) => ({
  success: true,
  data: {
    revisionId: "550e8400-e29b-41d4-a716-446655440000",
    number: 1,
    lockVersion: 0,
    locale,
    expiresAt,
    page: {
      title: "Private draft fixture",
      slug: "fixture-draft",
      body: "Private content",
      seoTitle: null,
      seoDescription: null,
    },
    blocks: [{ id: "550e8400-e29b-41d4-a716-446655440001", type: "SPACER", content: null }],
  },
});
const fetchMock = vi.fn<typeof fetch>();
beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});
function submit(value = token) {
  fireEvent.change(screen.getByLabelText("Preview token"), { target: { value } });
  fireEvent.click(screen.getByRole("button", { name: "Önizle" }));
}
describe("Secure draft preview UI", () => {
  it("renders a valid draft, clears the token, marks missing translation and closes", async () => {
    fetchMock.mockResolvedValue(Response.json(preview()));
    render(<PreviewPanel locale="tr" />);
    submit();
    await screen.findByRole("heading", { name: "Private draft fixture" });
    expect((screen.getByLabelText("Preview token") as HTMLInputElement).value).toBe("");
    expect(screen.getByText("SPACER: Çeviri eksik")).toBeTruthy();
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/draft-preview",
      expect.objectContaining({
        method: "POST",
        cache: "no-store",
        body: JSON.stringify({ token, locale: "tr" }),
      }),
    );
    fireEvent.click(screen.getByRole("button", { name: "Kapat" }));
    expect(screen.queryByText("Private content")).toBeNull();
  });
  it.each(["wrong locale", "expired"])("does not expose %s content", async (scenario) => {
    fetchMock.mockResolvedValue(
      Response.json(
        scenario === "wrong locale"
          ? preview("en")
          : preview("tr", new Date(Date.now() - 60000).toISOString()),
      ),
    );
    render(<PreviewPanel locale="tr" />);
    submit();
    await screen.findByRole("alert");
    expect(screen.queryByText("Private content")).toBeNull();
  });
  it("rejects invalid token format without fetching", async () => {
    render(<PreviewPanel locale="tr" />);
    submit("bad");
    await screen.findByRole("alert");
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
