// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createMemoryRouter, RouterProvider } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { LoginData, BlogDocument } from "@corporate-web/contracts";
import { BlogManagementPage } from "@/pages/blog/BlogManagementPage";
import { RequirePermission } from "@/app/router/guards";
import { permissions } from "@/features/auth/utils/permissions";
import { authStore } from "@/stores/auth.store";
import { ApiError } from "@/services/api/api-error";
import * as api from "@/features/blog/services/blog.api";
vi.mock("@/features/blog/services/blog.api", async (original) => ({
  ...(await original<typeof api>()),
  listBlog: vi.fn(),
  getBlogEditor: vi.fn(),
  getBlogChoice: vi.fn(),
  saveBlog: vi.fn(),
  saveBlogTranslation: vi.fn(),
  deleteBlogTranslation: vi.fn(),
  saveBlogMedia: vi.fn(),
  saveBlogRelationships: vi.fn(),
  deleteBlog: vi.fn(),
}));
// Real Tiptap behavior is covered by blog-rich-text.test.tsx; this verifies parent wiring.
vi.mock("@/features/blog/components/BlogRichTextEditor", () => ({
  BlogRichTextEditor: ({
    label,
    onChange,
    disabled,
  }: {
    label: string;
    onChange: (value: { valid: true; document: BlogDocument } | { valid: false }) => void;
    disabled: boolean;
  }) => (
    <div>
      <button
        type="button"
        disabled={disabled}
        onClick={() =>
          onChange({
            valid: true,
            document: {
              type: "doc",
              content: [{ type: "paragraph", content: [{ type: "text", text: "Edited" }] }],
            },
          })
        }
      >
        Edit {label}
      </button>
      <button type="button" disabled={disabled} onClick={() => onChange({ valid: false })}>
        Invalidate {label}
      </button>
    </div>
  ),
}));
vi.mock("@/features/media/components/MediaPicker", () => ({
  MediaPicker: ({
    onSelect,
    onClose,
  }: {
    onSelect: (ids: string[]) => void;
    onClose: () => void;
  }) => (
    <button
      type="button"
      onClick={() => {
        onSelect([image]);
        onClose();
      }}
    >
      Choose fixture image
    </button>
  ),
}));
vi.mock("@/features/corporate-content/components/CoverPreview", () => ({
  CoverPreview: ({ id }: { id: string }) => <p>{id}</p>,
}));
const id = "550e8400-e29b-41d4-a716-446655440000";
const author = "550e8400-e29b-41d4-a716-446655440001";
const category = "550e8400-e29b-41d4-a716-446655440002";
const image = "550e8400-e29b-41d4-a716-446655440003";
const date = "2026-12-15T00:00:00.000Z";
const login: LoginData = {
  user: { id, email: "admin@example.com", displayName: "Admin", role: "ADMIN" },
  accessToken: "fixture-access-token",
  csrfToken: "fixture-csrf-token",
  expiresIn: 900,
  tokenType: "Bearer",
};
const detail = {
  id,
  authorId: author,
  title: "Example",
  slug: "example",
  excerpt: "Summary",
  body: { type: "doc", content: [] } as BlogDocument,
  seoTitle: null,
  seoDescription: null,
  isFeatured: false,
  createdAt: date,
  updatedAt: date,
};
const relationships = { categoryIds: [], tagIds: [] };
const pagination = {
  page: 1,
  limit: 20,
  total: 1,
  totalPages: 1,
  hasNextPage: false,
  hasPreviousPage: false,
};
let client: QueryClient;
function show(kind: api.BlogKind = "blog-posts") {
  const required = {
    "blog-posts": permissions.blogPosts.read,
    "blog-authors": permissions.blogAuthors.read,
    "blog-categories": permissions.blogCategories.read,
    "blog-tags": permissions.blogTags.read,
  }[kind];
  const router = createMemoryRouter([
    {
      path: "/",
      element: (
        <RequirePermission permissions={[required]}>
          <BlogManagementPage kind={kind} />
        </RequirePermission>
      ),
    },
    { path: "/other", element: <h1>Other page</h1> },
  ]);
  render(
    <QueryClientProvider client={client}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
  return router;
}
async function edit() {
  fireEvent.click(await screen.findByRole("button", { name: "Edit Example" }));
  await screen.findByLabelText("EN Title");
}
function change(label: string, value: string) {
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
}
beforeEach(() => {
  vi.resetAllMocks();
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  authStore.getState().acceptSession(authStore.getState().beginTransition(), login);
  vi.mocked(api.listBlog).mockImplementation(async (kind) => ({
    rows: [
      {
        id: kind === "blog-authors" ? author : kind === "blog-categories" ? category : id,
        label:
          kind === "blog-authors"
            ? "Writer"
            : kind === "blog-categories"
              ? "Architecture"
              : "Example",
        slug: "example",
        flag: "",
        updatedAt: date,
      },
    ],
    pagination,
  }));
  vi.mocked(api.getBlogEditor).mockResolvedValue({
    detail,
    translation: null,
    mediaId: null,
    relationships,
  });
  vi.mocked(api.getBlogChoice).mockResolvedValue("Writer");
  vi.spyOn(window, "confirm").mockReturnValue(true);
});
afterEach(() => {
  cleanup();
  client.clear();
  authStore.getState().clearSession(authStore.getState().generation);
  vi.restoreAllMocks();
});
describe("Blog management workspace", () => {
  it("lists and filters posts", async () => {
    show();
    await screen.findByRole("button", { name: "Edit Example" });
    change("Search", "node");
    fireEvent.click(screen.getByRole("button", { name: /^Search$/ }));
    await waitFor(() =>
      expect(api.listBlog).toHaveBeenCalledWith(
        "blog-posts",
        expect.objectContaining({ search: "node", page: 1 }),
        expect.any(AbortSignal),
      ),
    );
  });
  it("creates an author profile without a linked user", async () => {
    vi.mocked(api.saveBlog).mockResolvedValue({
      id: author,
      displayName: "New writer",
      slug: "new-writer",
      userId: null,
      isActive: true,
      createdAt: date,
      updatedAt: date,
    });
    show("blog-authors");
    fireEvent.click(await screen.findByRole("button", { name: "New blog author" }));
    change("EN Display name", "New writer");
    change("EN Slug", "new-writer");
    fireEvent.click(screen.getByRole("button", { name: "Create record" }));
    await waitFor(() =>
      expect(api.saveBlog).toHaveBeenCalledWith("blog-authors", null, {
        displayName: "New writer",
        slug: "new-writer",
        userId: null,
        isActive: true,
      }),
    );
    await screen.findByText("English content saved.");
    expect(screen.queryByText("Turkish translation")).toBeNull();
  });
  it("creates a post with an active author and opens additional sections", async () => {
    vi.mocked(api.saveBlog).mockResolvedValue(detail);
    show();
    fireEvent.click(await screen.findByRole("button", { name: "New blog post" }));
    change("EN Title", "Example");
    change("EN Slug", "example");
    fireEvent.click(screen.getByRole("button", { name: "Choose Author" }));
    fireEvent.click(await screen.findByRole("button", { name: "Select Writer" }));
    fireEvent.click(screen.getByRole("button", { name: "Create record" }));
    await waitFor(() =>
      expect(api.saveBlog).toHaveBeenCalledWith(
        "blog-posts",
        null,
        expect.objectContaining({ authorId: author, title: "Example" }),
      ),
    );
    await screen.findByRole("heading", { name: "Turkish translation" });
  });
  it("saves edited document and title without overwriting unrelated fields", async () => {
    const body: BlogDocument = {
      type: "doc",
      content: [{ type: "paragraph", content: [{ type: "text", text: "Edited" }] }],
    };
    vi.mocked(api.saveBlog).mockResolvedValue({ ...detail, title: "Changed", body });
    show();
    await edit();
    change("EN Title", "Changed");
    fireEvent.click(screen.getByRole("button", { name: "Edit EN Blog content" }));
    fireEvent.click(screen.getByRole("button", { name: "Save English" }));
    await waitFor(() =>
      expect(api.saveBlog).toHaveBeenCalledWith("blog-posts", id, { title: "Changed", body }),
    );
  });
  it("blocks invalid document and protects unsaved changes", async () => {
    show();
    await edit();
    fireEvent.click(screen.getByRole("button", { name: "Invalidate EN Blog content" }));
    expect(
      (screen.getByRole("button", { name: "Save English" }) as HTMLButtonElement).disabled,
    ).toBe(true);
    vi.mocked(window.confirm).mockReturnValue(false);
    fireEvent.click(screen.getByRole("button", { name: "Back to list" }));
    expect(screen.getByLabelText("EN Title")).toBeTruthy();
    expect(api.saveBlog).not.toHaveBeenCalled();
  });
  it("saves Turkish independently and sends atomic relationship expected/next", async () => {
    vi.mocked(api.saveBlogTranslation).mockResolvedValue({
      postId: id,
      locale: "tr",
      title: "Merhaba",
      slug: "merhaba",
      excerpt: "",
      body: { type: "doc", content: [] },
      seoTitle: null,
      seoDescription: null,
      createdAt: date,
      updatedAt: date,
    });
    vi.mocked(api.saveBlogRelationships).mockResolvedValue({ categoryIds: [category], tagIds: [] });
    show();
    await edit();
    change("TR Title", "Merhaba");
    change("TR Slug", "merhaba");
    fireEvent.click(screen.getByRole("button", { name: "Save Turkish" }));
    await screen.findByText("Turkish translation saved.");
    expect(api.saveBlog).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Choose Categories" }));
    fireEvent.click(await screen.findByRole("button", { name: "Select Architecture" }));
    fireEvent.click(screen.getByRole("button", { name: "Save relationships" }));
    await waitFor(() =>
      expect(api.saveBlogRelationships).toHaveBeenCalledWith(id, {
        expected: relationships,
        next: { categoryIds: [category], tagIds: [] },
      }),
    );
  });
  it("saves media separately", async () => {
    vi.mocked(api.saveBlogMedia).mockResolvedValue(image);
    show();
    await edit();
    fireEvent.click(screen.getByRole("button", { name: "Choose image" }));
    fireEvent.click(screen.getByRole("button", { name: "Choose fixture image" }));
    fireEvent.click(screen.getByRole("button", { name: "Save image" }));
    await waitFor(() => expect(api.saveBlogMedia).toHaveBeenCalledWith("blog-posts", id, image));
    expect(api.saveBlog).not.toHaveBeenCalled();
  });
  it("blocks retries after an uncertain write", async () => {
    vi.mocked(api.saveBlog).mockRejectedValue(
      new ApiError({ kind: "timeout", code: "REQUEST_TIMEOUT", message: "Timeout" }),
    );
    show();
    await edit();
    change("EN Title", "Changed");
    fireEvent.click(screen.getByRole("button", { name: "Save English" }));
    await screen.findByText(/Save outcome is uncertain/);
    expect(screen.getByRole("button", { name: "Save English" }).closest("fieldset")?.disabled).toBe(
      true,
    );
    expect(api.saveBlog).toHaveBeenCalledTimes(1);
  });
  it.each(["blog-categories", "blog-tags"] as const)(
    "creates taxonomy records for %s",
    async (kind) => {
      vi.mocked(api.saveBlog).mockResolvedValue({
        id: category,
        name: "Architecture",
        slug: "architecture",
        description: "",
        createdAt: date,
        updatedAt: date,
      });
      show(kind);
      fireEvent.click(
        await screen.findByRole("button", {
          name: kind === "blog-categories" ? "New blog category" : "New blog tag",
        }),
      );
      change("EN Name", "Architecture");
      change("EN Slug", "architecture");
      fireEvent.click(screen.getByRole("button", { name: "Create record" }));
      await waitFor(() =>
        expect(api.saveBlog).toHaveBeenCalledWith(kind, null, {
          name: "Architecture",
          slug: "architecture",
          description: "",
        }),
      );
      await screen.findByRole("heading", { name: "Turkish translation" });
    },
  );
  it("preserves relationship edits on a stale conflict", async () => {
    vi.mocked(api.saveBlogRelationships).mockRejectedValue(
      new ApiError({
        kind: "http",
        status: 409,
        code: "BLOG_RELATIONSHIPS_CONFLICT",
        message: "Conflict",
      }),
    );
    show();
    await edit();
    fireEvent.click(screen.getByRole("button", { name: "Choose Categories" }));
    fireEvent.click(await screen.findByRole("button", { name: "Select Architecture" }));
    fireEvent.click(screen.getByRole("button", { name: "Save relationships" }));
    await screen.findByRole("alert");
    expect(screen.getByRole("alert").textContent).toContain("Conflict");
    expect(
      (screen.getByRole("button", { name: "Save relationships" }) as HTMLButtonElement).disabled,
    ).toBe(false);
    expect(screen.getByText("Unsaved changes")).toBeTruthy();
  });
  it("denies non-admin routes without fetching blog data", async () => {
    authStore.getState().acceptSession(authStore.getState().beginTransition(), {
      ...login,
      user: { ...login.user, role: "EDITOR" },
    });
    show();
    await screen.findByText(/403/);
    expect(api.listBlog).not.toHaveBeenCalled();
  });
});
