// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CorporateImport } from "@/features/pages/components/CorporateImport";
import { listContent } from "@/features/corporate-content/services/content.api";
vi.mock("@/features/corporate-content/services/content.api", async (original) => ({
  ...(await original<typeof import("@/features/corporate-content/services/content.api")>()),
  listContent: vi.fn(),
}));
const id = "550e8400-e29b-41d4-a716-446655440000";
let client: QueryClient;
const onImport = vi.fn();
beforeEach(() => {
  vi.resetAllMocks();
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  vi.mocked(listContent).mockResolvedValue({
    success: true,
    data: [
      {
        id,
        title: "Service fixture",
        position: 0,
        isVisible: true,
        isFeatured: true,
        updatedAt: "2026-12-15T00:00:00.000Z",
      },
    ],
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
});
afterEach(() => {
  cleanup();
  client.clear();
  vi.restoreAllMocks();
});
function show(disabled = false) {
  render(
    <QueryClientProvider client={client}>
      <CorporateImport scope="fixture" disabled={disabled} onImport={onImport} />
    </QueryClientProvider>,
  );
}
describe("corporate import selector", () => {
  it("loads visible records and imports only selected IDs after confirmation", async () => {
    vi.spyOn(window, "confirm").mockReturnValue(true);
    show();
    fireEvent.click(screen.getByRole("button", { name: "Choose corporate records" }));
    fireEvent.click(await screen.findByRole("checkbox", { name: /Service fixture/ }));
    fireEvent.click(screen.getByRole("button", { name: "Import selected (1/10)" }));
    expect(listContent).toHaveBeenCalledWith(
      "services",
      expect.objectContaining({ isVisible: "true", sortBy: "position" }),
      expect.anything(),
    );
    expect(onImport).toHaveBeenCalledWith({ kind: "services", ids: [id], featuredOnly: false });
  });
  it("disables selection when draft cannot be edited", () => {
    show(true);
    expect(
      (screen.getByRole("button", { name: "Choose corporate records" }) as HTMLButtonElement)
        .disabled,
    ).toBe(true);
    expect(listContent).not.toHaveBeenCalled();
  });
  it("does not submit when confirmation is canceled", async () => {
    vi.spyOn(window, "confirm").mockReturnValue(false);
    show();
    fireEvent.click(screen.getByRole("button", { name: "Choose corporate records" }));
    fireEvent.click(await screen.findByRole("checkbox", { name: /Service fixture/ }));
    fireEvent.click(screen.getByRole("button", { name: "Import selected (1/10)" }));
    expect(onImport).not.toHaveBeenCalled();
  });
});
