// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  createDefaultPageBlock,
  type LoginData,
  type PageBlockDataResponse,
  type PageDetailData,
  type BlockTranslationData,
} from "@corporate-web/contracts";
import { BlockTranslationManager } from "@/features/pages/components/BlockTranslationManager";
import * as pages from "@/features/pages/services/pages.api";
import * as blocks from "@/features/pages/services/blocks.api";
import * as translations from "@/features/pages/services/translations.api";
import * as api from "@/features/pages/services/block-translations.api";
import { authStore } from "@/stores/auth.store";
vi.mock("@/features/media/components/MediaPicker", () => ({ MediaPicker: () => null }));
vi.mock("@/features/pages/services/pages.api", async (original) => ({
  ...(await original<typeof pages>()),
  getPage: vi.fn(),
}));
vi.mock("@/features/pages/services/blocks.api", async (original) => ({
  ...(await original<typeof blocks>()),
  listBlocks: vi.fn(),
}));
vi.mock("@/features/pages/services/translations.api", async (original) => ({
  ...(await original<typeof translations>()),
  listTranslations: vi.fn(),
}));
vi.mock("@/features/pages/services/block-translations.api", async (original) => ({
  ...(await original<typeof api>()),
  listBlockTranslations: vi.fn(),
  saveBlockTranslation: vi.fn(),
  deleteBlockTranslation: vi.fn(),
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

const translated: BlockTranslationData = {
  blockId,
  locale: "tr",
  content: block.content,
  createdAt: date,
  updatedAt: date,
};
let client: QueryClient;
let rows: BlockTranslationData[];
function open(scope = authStore.getState().session?.scopeId) {
  if (!scope) throw new Error("Missing session fixture");
  const props = {
    scope,
    pageId: id,
    onBack: vi.fn(),
    onBusyChange: vi.fn(),
    onEditingChange: vi.fn(),
  };
  render(
    <QueryClientProvider client={client}>
      <BlockTranslationManager {...props} />
    </QueryClientProvider>,
  );
  return props;
}
const button = (name: string | RegExp) => screen.getByRole("button", { name }) as HTMLButtonElement;
async function select() {
  fireEvent.click(await screen.findByRole("button", { name: /1\. Spacer/ }));
}
beforeEach(() => {
  vi.resetAllMocks();
  client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
  authStore.getState().acceptSession(authStore.getState().beginTransition(), login);
  rows = [];
  vi.mocked(pages.getPage).mockResolvedValue({ success: true, data: page });
  vi.mocked(blocks.listBlocks).mockResolvedValue({ success: true, data: [block] });
  vi.mocked(translations.listTranslations).mockResolvedValue({ success: true, data: [] });
  vi.mocked(api.listBlockTranslations).mockImplementation(async () => ({
    success: true,
    data: [...rows],
  }));
  vi.mocked(api.saveBlockTranslation).mockImplementation(async (_page, _block, content) => {
    const row = { ...translated, content };
    rows = [row];
    return { success: true, data: row };
  });
  vi.mocked(api.deleteBlockTranslation).mockImplementation(async () => {
    rows = [];
    return undefined;
  });
  vi.spyOn(window, "confirm").mockReturnValue(true);
});
afterEach(() => {
  cleanup();
  client.clear();
  authStore.getState().clearSession(authStore.getState().generation);
  vi.restoreAllMocks();
});
describe("Block translation manager", () => {
  it("does not query a different session scope", () => {
    open("other-scope");
    expect(pages.getPage).not.toHaveBeenCalled();
    expect(api.listBlockTranslations).not.toHaveBeenCalled();
  });
  it("does not query for an editor", () => {
    authStore.getState().acceptSession(authStore.getState().beginTransition(), {
      ...login,
      user: { ...login.user, role: "EDITOR" },
    });
    open();
    expect(api.listBlockTranslations).not.toHaveBeenCalled();
    expect(screen.queryByRole("heading")).toBeNull();
  });
  it("creates a missing translation using copied content", async () => {
    const props = open();
    await select();
    fireEvent.click(button("Copy original content"));
    fireEvent.click(button("Save content"));
    await screen.findByText("Block translation saved.");
    await screen.findByText(/Translation exists/);
    expect(api.saveBlockTranslation).toHaveBeenCalledExactlyOnceWith(
      id,
      blockId,
      block.content,
      false,
    );
    expect(props.onEditingChange).toHaveBeenCalledWith(true);
    expect(props.onEditingChange).toHaveBeenLastCalledWith(false);
    await waitFor(() => expect(props.onBusyChange).toHaveBeenLastCalledWith(false));
  });
  it("blocks published-page writes", async () => {
    rows = [translated];
    vi.mocked(pages.getPage).mockResolvedValue({
      success: true,
      data: { ...page, status: "PUBLISHED", publishedAt: date },
    });
    open();
    await select();
    expect(button("Edit block translation").disabled).toBe(true);
    expect(button("Delete block translation").disabled).toBe(true);
    expect(api.saveBlockTranslation).not.toHaveBeenCalled();
  });
  it("previews missing translations without English fallback", async () => {
    open();
    fireEvent.click(await screen.findByRole("button", { name: "Preview Turkish content" }));
    expect(screen.getByText(/Missing enabled blocks: 1/)).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Missing Turkish page translation" })).toBeTruthy();
    expect(screen.getByText("No enabled blocks to preview.")).toBeTruthy();
    expect(screen.queryByRole("heading", { name: page.title })).toBeNull();
  });
  it("deletes only after explicit confirmation", async () => {
    rows = [translated];
    open();
    await select();
    vi.mocked(window.confirm).mockReturnValue(false);
    fireEvent.click(button("Delete block translation"));
    expect(api.deleteBlockTranslation).not.toHaveBeenCalled();
    vi.mocked(window.confirm).mockReturnValue(true);
    fireEvent.click(button("Delete block translation"));
    await screen.findByText("Block translation deleted.");
    await screen.findByText(/Missing translation/);
    expect(api.deleteBlockTranslation).toHaveBeenCalledExactlyOnceWith(id, blockId);
  });
  it("requires review after an uncertain mutation", async () => {
    vi.mocked(api.saveBlockTranslation).mockRejectedValue(new Error("offline"));
    open();
    await select();
    fireEvent.click(button("Create block translation"));
    fireEvent.click(button("Save content"));
    await screen.findByText(
      "The operation could not be confirmed. Review saved data before retrying.",
    );
    expect(button("Save content").disabled).toBe(true);
    expect(api.saveBlockTranslation).toHaveBeenCalledTimes(1);
  });
});
