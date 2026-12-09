// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  createDefaultPageBlock,
  pageBlockContentSchema,
  type LoginData,
  type PageBlockDataResponse,
  type PageDetailData,
} from "@corporate-web/contracts";
import { PageBuilder } from "@/features/pages/components/PageBuilder";
import * as api from "@/features/pages/services/blocks.api";
import * as pagesApi from "@/features/pages/services/pages.api";
import { ApiError } from "@/services/api/api-error";
import { authStore } from "@/stores/auth.store";
vi.mock("@/features/media/components/MediaPicker", () => ({ MediaPicker: () => null }));
vi.mock("@/features/pages/services/blocks.api", async (original) => ({
  ...(await original<typeof api>()),
  listBlocks: vi.fn(),
  createBlock: vi.fn(),
  updateBlock: vi.fn(),
  deleteBlock: vi.fn(),
  reorderBlocks: vi.fn(),
}));
vi.mock("@/features/pages/services/pages.api", async (original) => ({
  ...(await original<typeof pagesApi>()),
  getPage: vi.fn(),
}));
const date = "2026-01-01T00:00:00.000Z";
const id = "550e8400-e29b-41d4-a716-446655440000";
const blockId = "550e8400-e29b-41d4-a716-446655440001";
const login: LoginData = {
  user: { id, email: "admin@example.com", displayName: "Admin", role: "ADMIN" },
  accessToken: "fixture-access-token",
  csrfToken: "fixture-csrf-token",
  expiresIn: 900,
  tokenType: "Bearer",
};
const page: PageDetailData = {
  id,
  title: "About",
  slug: "about",
  body: "",
  status: "DRAFT",
  seoTitle: null,
  seoDescription: null,
  createdById: id,
  updatedById: id,
  publishedAt: null,
  createdAt: date,
  updatedAt: date,
};
const block: PageBlockDataResponse = {
  id: blockId,
  pageId: id,
  position: 0,
  isEnabled: true,
  createdAt: date,
  updatedAt: date,
  content: createDefaultPageBlock("SPACER"),
};
let client: QueryClient;
let rows: PageBlockDataResponse[];
function open() {
  const scope = authStore.getState().session?.scopeId;
  if (!scope) throw new Error("Missing session");
  render(
    <QueryClientProvider client={client}>
      <PageBuilder scope={scope} pageId={id} onBack={vi.fn()} onBusyChange={vi.fn()} />
    </QueryClientProvider>,
  );
}
const button = (name: string) => screen.getByRole("button", { name }) as HTMLButtonElement;
async function ready() {
  await waitFor(() => expect(button("Add block").disabled).toBe(false));
}
beforeEach(() => {
  vi.resetAllMocks();
  client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
  rows = [];
  authStore.getState().acceptSession(authStore.getState().beginTransition(), login);
  vi.mocked(pagesApi.getPage).mockResolvedValue({ success: true, data: page });
  vi.mocked(api.listBlocks).mockImplementation(async () => ({ success: true, data: rows }));
  vi.mocked(api.createBlock).mockImplementation(async (_id, content) => {
    const created = { ...block, content };
    rows = [created];
    return { success: true, data: created };
  });
  vi.mocked(api.updateBlock).mockImplementation(async () => {
    const updated = { ...block, isEnabled: false };
    rows = [updated];
    return { success: true, data: updated };
  });
  vi.mocked(api.deleteBlock).mockImplementation(async () => {
    rows = [];
    return undefined;
  });
});
afterEach(() => {
  cleanup();
  client.clear();
  authStore.getState().clearSession(authStore.getState().generation);
});
describe("Page builder foundation", () => {
  it("loads an empty draft and adds a registry default", async () => {
    open();
    await screen.findByText("No blocks yet.");
    await ready();
    fireEvent.change(screen.getByLabelText("Block type"), { target: { value: "SPACER" } });
    fireEvent.click(button("Add block"));
    await screen.findByRole("heading", { name: "1. Spacer" });
    expect(api.createBlock).toHaveBeenCalledWith(id, createDefaultPageBlock("SPACER"));
    expect(api.createBlock).toHaveBeenCalledTimes(1);
  });
  it("shows configuration and persists visibility", async () => {
    rows = [block];
    open();
    await ready();
    fireEvent.click(button("Details"));
    expect(screen.getByText("Spacer · Schema v1")).toBeTruthy();
    fireEvent.click(button("Disable"));
    await screen.findByRole("button", { name: "Enable" });
    expect(api.updateBlock).toHaveBeenCalledWith(id, blockId, { isEnabled: false });
  });
  it("requires explicit delete confirmation and supports cancel", async () => {
    rows = [block];
    open();
    await ready();
    fireEvent.click(button("Delete block"));
    fireEvent.click(button("Cancel delete"));
    expect(api.deleteBlock).not.toHaveBeenCalled();
    fireEvent.click(button("Delete block"));
    fireEvent.click(button("Confirm delete"));
    await screen.findByText("No blocks yet.");
    expect(api.deleteBlock).toHaveBeenCalledWith(id, blockId);
  });
  it("uses fresh publication state to prevent writes", async () => {
    rows = [block];
    vi.mocked(pagesApi.getPage).mockResolvedValue({
      success: true,
      data: { ...page, status: "PUBLISHED", publishedAt: date },
    });
    open();
    await screen.findByText(/Published pages are read-only/);
    expect(button("Add block").disabled).toBe(true);
    expect(screen.queryByRole("button", { name: "Disable" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Delete block" })).toBeNull();
  });
  it("does not retry ambiguous create and reconciles the list", async () => {
    vi.mocked(api.createBlock).mockImplementationOnce(async () => {
      rows = [block];
      throw new Error("network");
    });
    open();
    await ready();
    fireEvent.click(button("Add block"));
    await screen.findByText(/operation could not be confirmed/);
    await screen.findByRole("heading", { name: "1. Spacer" });
    expect(api.createBlock).toHaveBeenCalledTimes(1);
    expect(api.listBlocks).toHaveBeenCalledTimes(2);
  });
  it("hides private data after the session is cleared", async () => {
    rows = [block];
    open();
    await screen.findByRole("heading", { name: "1. Spacer" });
    act(() => {
      authStore.getState().clearSession(authStore.getState().generation);
    });
    expect(screen.queryByRole("heading", { name: "Page Builder" })).toBeNull();
  });
});

const secondId = "550e8400-e29b-41d4-a716-446655440002";
const second: PageBlockDataResponse = {
  ...block,
  id: secondId,
  position: 1,
  content: createDefaultPageBlock("HERO"),
};
function setupOrder() {
  rows = [block, second];
  vi.mocked(api.reorderBlocks).mockImplementation(async (_pageId, order) => {
    rows = order.blockIds.map((blockId, position) => {
      const row = rows.find((item) => item.id === blockId);
      if (!row) throw new Error("Missing fixture");
      return { ...row, position };
    });
    return { success: true, data: rows };
  });
}
const order = { expectedBlockIds: [blockId, secondId], blockIds: [secondId, blockId] };
function transfer() {
  const data = new Map<string, string>();
  return {
    effectAllowed: "none",
    dropEffect: "none",
    setData: (key: string, value: string) => data.set(key, value),
    getData: (key: string) => data.get(key) ?? "",
  };
}
describe("Page builder ordering", () => {
  it("moves down using a keyboard-accessible button and reloads the server order", async () => {
    setupOrder();
    open();
    await ready();
    expect(button("Move block 1 up").disabled).toBe(true);
    expect(button("Move block 2 down").disabled).toBe(true);
    fireEvent.click(button("Move block 1 down"));
    await screen.findByRole("heading", { name: "2. Spacer" });
    await ready();
    expect(api.reorderBlocks).toHaveBeenCalledWith(id, order);
    expect(api.reorderBlocks).toHaveBeenCalledTimes(1);
    expect(screen.getByText("Block order saved.")).toBeTruthy();
  });
  it("drags a block onto another row and persists the same permutation", async () => {
    setupOrder();
    open();
    await ready();
    const dataTransfer = transfer();
    const handle = screen.getAllByTitle("Drag block to reorder")[0]!;
    const target = screen.getAllByRole("listitem")[1]!;
    fireEvent.dragStart(handle, { dataTransfer });
    fireEvent.dragOver(target, { dataTransfer });
    fireEvent.drop(target, { dataTransfer });
    await screen.findByRole("heading", { name: "2. Spacer" });
    expect(api.reorderBlocks).toHaveBeenCalledWith(id, order);
    expect(api.reorderBlocks).toHaveBeenCalledTimes(1);
  });
  it("ignores external drops and cancelled drags", async () => {
    setupOrder();
    open();
    await ready();
    const dataTransfer = transfer();
    const handle = screen.getAllByTitle("Drag block to reorder")[0]!;
    const target = screen.getAllByRole("listitem")[1]!;
    fireEvent.drop(target, { dataTransfer });
    fireEvent.dragStart(handle, { dataTransfer });
    fireEvent.dragEnd(handle, { dataTransfer });
    fireEvent.drop(target, { dataTransfer });
    expect(api.reorderBlocks).not.toHaveBeenCalled();
  });
  it("refreshes on a stale order conflict without retrying", async () => {
    setupOrder();
    vi.mocked(api.reorderBlocks).mockImplementationOnce(async () => {
      rows = [
        { ...second, position: 0 },
        { ...block, position: 1 },
      ];
      throw new ApiError({
        kind: "http",
        code: "BLOCK_ORDER_CONFLICT",
        message: "Conflict",
        status: 409,
      });
    });
    open();
    await ready();
    fireEvent.click(button("Move block 1 down"));
    await screen.findByText(/Block order changed/);
    await screen.findByRole("heading", { name: "2. Spacer" });
    expect(api.reorderBlocks).toHaveBeenCalledTimes(1);
  });
  it("removes ordering controls from published pages", async () => {
    setupOrder();
    vi.mocked(pagesApi.getPage).mockResolvedValue({
      success: true,
      data: { ...page, status: "PUBLISHED", publishedAt: date },
    });
    open();
    await screen.findByRole("heading", { name: "1. Spacer" });
    expect(screen.queryByRole("button", { name: "Move block 1 down" })).toBeNull();
    expect(screen.queryAllByTitle("Drag block to reorder")).toHaveLength(0);
    expect(api.reorderBlocks).not.toHaveBeenCalled();
  });
});

describe("Page builder content editing", () => {
  async function editSpacer() {
    rows = [block];
    open();
    await ready();
    fireEvent.click(button("Details"));
    fireEvent.click(button("Edit content"));
  }
  it("persists content only after explicit save and reconciles the list", async () => {
    vi.mocked(api.updateBlock).mockImplementation(async (_pageId, _blockId, patch) => {
      const updated = {
        ...block,
        content: patch.content ? pageBlockContentSchema.parse(patch.content) : block.content,
      };
      rows = [updated];
      return { success: true, data: updated };
    });
    await editSpacer();
    expect(button("Save content").disabled).toBe(true);
    fireEvent.change(screen.getByLabelText("Size"), { target: { value: "XL" } });
    expect(api.updateBlock).not.toHaveBeenCalled();
    expect(button("Add block").disabled).toBe(true);
    expect(button("Back to pages").disabled).toBe(true);
    fireEvent.click(button("Save content"));
    await screen.findByText("Block content saved.");
    await ready();
    expect(api.updateBlock).toHaveBeenCalledTimes(1);
    expect(api.updateBlock).toHaveBeenCalledWith(id, blockId, {
      content: { type: "SPACER", schemaVersion: 1, data: { size: "XL" } },
    });
    fireEvent.click(button("Edit content"));
    expect((screen.getByLabelText("Size") as HTMLSelectElement).value).toBe("XL");
  });
  it("discards local content without any request", async () => {
    await editSpacer();
    fireEvent.change(screen.getByLabelText("Size"), { target: { value: "LG" } });
    fireEvent.click(button("Cancel content edit"));
    expect(api.updateBlock).not.toHaveBeenCalled();
    expect(button("Add block").disabled).toBe(false);
    fireEvent.click(button("Edit content"));
    expect((screen.getByLabelText("Size") as HTMLSelectElement).value).toBe("MD");
  });
  it("retains the draft on an uncertain response without retrying automatically", async () => {
    vi.mocked(api.updateBlock).mockRejectedValueOnce(new Error("network"));
    await editSpacer();
    fireEvent.change(screen.getByLabelText("Size"), { target: { value: "SM" } });
    fireEvent.click(button("Save content"));
    await screen.findByText(/operation could not be confirmed/);
    await waitFor(() => expect(button("Save content").disabled).toBe(false));
    expect((screen.getByLabelText("Size") as HTMLSelectElement).value).toBe("SM");
    expect(api.updateBlock).toHaveBeenCalledTimes(1);
  });
  it("blocks a save when refreshed content differs from the edit snapshot", async () => {
    await editSpacer();
    fireEvent.change(screen.getByLabelText("Size"), { target: { value: "XL" } });
    rows = [{ ...block, content: { type: "SPACER", schemaVersion: 1, data: { size: "LG" } } }];
    fireEvent.click(button("Refresh blocks"));
    await screen.findByText(/Saved content changed/);
    expect(button("Save content").disabled).toBe(true);
    expect(api.updateBlock).not.toHaveBeenCalled();
    fireEvent.click(button("Cancel content edit"));
    await ready();
    fireEvent.click(button("Edit content"));
    expect((screen.getByLabelText("Size") as HTMLSelectElement).value).toBe("LG");
  });
  it("does not expose editing on a published page", async () => {
    rows = [block];
    vi.mocked(pagesApi.getPage).mockResolvedValue({
      success: true,
      data: { ...page, status: "PUBLISHED", publishedAt: date },
    });
    open();
    await screen.findByRole("heading", { name: "1. Spacer" });
    fireEvent.click(button("Details"));
    expect(screen.queryByRole("button", { name: "Edit content" })).toBeNull();
  });
});

describe("Saved page preview", () => {
  it("opens a read-only preview and returns to the builder without mutation", async () => {
    rows = [block];
    open();
    await ready();
    fireEvent.click(button("Preview page"));
    await screen.findByRole("article", { name: "Preview canvas" });
    expect(screen.queryByRole("button", { name: "Add block" })).toBeNull();
    fireEvent.click(button("Mobile"));
    expect(button("Mobile").getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(button("Back to builder"));
    expect(button("Add block")).toBeTruthy();
    expect(api.updateBlock).not.toHaveBeenCalled();
    expect(api.reorderBlocks).not.toHaveBeenCalled();
  });
  it("blocks preview while editing or confirming deletion", async () => {
    rows = [block];
    open();
    await ready();
    fireEvent.click(button("Details"));
    fireEvent.click(button("Edit content"));
    expect(button("Preview page").disabled).toBe(true);
    fireEvent.click(button("Cancel content edit"));
    fireEvent.click(button("Delete block"));
    expect(button("Preview page").disabled).toBe(true);
  });
  it("supports published pages and hides stale data on refresh failure", async () => {
    rows = [block];
    vi.mocked(pagesApi.getPage).mockResolvedValue({
      success: true,
      data: { ...page, status: "PUBLISHED", publishedAt: date },
    });
    open();
    await waitFor(() => expect(button("Preview page").disabled).toBe(false));
    fireEvent.click(button("Preview page"));
    await screen.findByRole("article", { name: "Preview canvas" });
    vi.mocked(api.listBlocks).mockRejectedValueOnce(new Error("network"));
    fireEvent.click(button("Refresh preview"));
    await screen.findByText("Unable to load preview. Refresh to try again.");
    expect(screen.queryByRole("article", { name: "Preview canvas" })).toBeNull();
  });
});
