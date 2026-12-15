// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { BlogPublicationSnapshot, BlogPublicationStatus } from "@corporate-web/contracts";
import { BlogPublicationPanel } from "@/features/blog/components/BlogPublicationPanel";
import * as api from "@/features/blog/services/blog-publication.api";
vi.mock("@/features/corporate-content/utils/content-editor", () => ({ activeScope: () => true }));
vi.mock("@/features/blog/components/BlogRichTextEditor", () => ({
  BlogRichTextEditor: () => <p>Read-only document</p>,
}));
vi.mock("@/features/corporate-content/components/CoverPreview", () => ({
  CoverPreview: () => <p>Image preview</p>,
}));
vi.mock("@/features/blog/services/blog-publication.api", () => ({
  blogPublicationKey: (scope: string, id: string) => [scope, "publication", id],
  getBlogPublication: vi.fn(),
  commandBlogPublication: vi.fn(),
}));
const id = "550e8400-e29b-41d4-a716-446655440000";
const revId = "550e8400-e29b-41d4-a716-446655440001";
const hash = "a".repeat(64);
const at = "2026-12-15T00:00:00.000Z";
const localized: BlogPublicationSnapshot["en"] = {
  title: "English",
  slug: "english",
  excerpt: "",
  body: {
    type: "doc",
    content: [{ type: "paragraph", content: [{ type: "text", text: "content" }] }],
  },
  seoTitle: null,
  seoDescription: null,
};
const snapshot: BlogPublicationSnapshot = {
  schemaVersion: 1,
  en: localized,
  tr: { ...localized, title: "Türkçe", slug: "turkce" },
  author: { id, displayName: "Writer", slug: "writer", isActive: true, photoMediaId: null },
  coverMediaId: null,
  isFeatured: false,
  categories: [],
  tags: [],
};
const draft: BlogPublicationStatus = {
  sourceHash: hash,
  blockers: [],
  working: null,
  live: null,
  history: [],
};
const review: NonNullable<BlogPublicationStatus["working"]> = {
  id: revId,
  number: 1,
  state: "IN_REVIEW",
  version: 0,
  sourceHash: hash,
  createdAt: at,
  updatedAt: at,
  publishedAt: null,
  retiredAt: null,
  createdById: id,
  approvedById: null,
  publishedById: null,
  withdrawnById: null,
  retiredById: null,
  snapshot,
};
let client: QueryClient;
function show(status: BlogPublicationStatus, disabled = false) {
  vi.mocked(api.getBlogPublication).mockResolvedValue(status);
  render(
    <QueryClientProvider client={client}>
      <BlogPublicationPanel
        scope="session"
        id={id}
        disabled={disabled}
        run={(action) => {
          void action().catch(() => undefined);
        }}
      />
    </QueryClientProvider>,
  );
}
async function load() {
  fireEvent.click(screen.getByRole("button", { name: "Load publication status" }));
  await screen.findByText(/Working:/);
}
beforeEach(() => {
  vi.resetAllMocks();
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  vi.spyOn(window, "confirm").mockReturnValue(true);
});
afterEach(() => {
  cleanup();
  client.clear();
  vi.restoreAllMocks();
});
describe("Blog publication workspace", () => {
  it("loads explicitly and submits the server source hash", async () => {
    show(draft);
    expect(api.getBlogPublication).not.toHaveBeenCalled();
    await load();
    vi.mocked(api.commandBlogPublication).mockResolvedValue({ ...draft, working: review });
    fireEvent.click(screen.getByRole("button", { name: "Submit for review" }));
    await waitFor(() =>
      expect(api.commandBlogPublication).toHaveBeenCalledWith(id, {
        action: "submit",
        expectedSourceHash: hash,
      }),
    );
    await screen.findByRole("button", { name: "Approve revision" });
  });
  it("blocks submission when required locales are missing", async () => {
    show({ ...draft, blockers: ["Translation required"] });
    await load();
    expect(
      (screen.getByRole("button", { name: "Submit for review" }) as HTMLButtonElement).disabled,
    ).toBe(true);
  });
  it("prevents approval of changed source and permits withdrawal", async () => {
    show({ ...draft, sourceHash: "b".repeat(64), working: review });
    await load();
    expect(
      (screen.getByRole("button", { name: "Approve revision" }) as HTMLButtonElement).disabled,
    ).toBe(true);
    vi.mocked(api.commandBlogPublication).mockResolvedValue(draft);
    fireEvent.click(screen.getByRole("button", { name: "Withdraw revision" }));
    await waitFor(() =>
      expect(api.commandBlogPublication).toHaveBeenCalledWith(id, {
        action: "withdraw",
        revisionId: revId,
        expectedVersion: 0,
      }),
    );
  });
  it("requires fresh status after a failed publish", async () => {
    show({ ...draft, working: { ...review, state: "APPROVED", version: 1, approvedById: id } });
    await load();
    vi.mocked(api.commandBlogPublication).mockRejectedValue(new Error("Conflict"));
    fireEvent.click(screen.getByRole("button", { name: "Publish revision" }));
    await waitFor(() =>
      expect(screen.queryByRole("button", { name: "Publish revision" })).toBeNull(),
    );
    expect(api.commandBlogPublication).toHaveBeenCalledWith(id, {
      action: "publish",
      revisionId: revId,
      expectedVersion: 1,
    });
    expect(screen.getByRole("button", { name: "Load publication status" })).toBeTruthy();
  });
});
