// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createMemoryRouter, RouterProvider } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { LoginData, PageDetailData, PageMediaData } from "@corporate-web/contracts";
import { PageEditor } from "@/features/pages/components/PageEditor";
import * as editorApi from "@/features/pages/services/page-editor.api";
import * as pagesApi from "@/features/pages/services/pages.api";
import * as readinessApi from "@/features/pages/services/publication-readiness.api";

vi.mock("@/features/pages/services/publication-readiness.api", async (original) => ({
  ...(await original<typeof readinessApi>()),
  getPublicationReadiness: vi.fn(),
}));

import * as mediaApi from "@/features/pages/services/page-media.api";
import { ApiError } from "@/services/api/api-error";
import { authStore } from "@/stores/auth.store";

vi.mock("@/features/pages/services/page-editor.api", () => ({
  createPage: vi.fn(),
  updatePage: vi.fn(),
  updatePageSeo: vi.fn(),
  checkPageSlug: vi.fn(),
}));
vi.mock("@/features/pages/services/pages.api", async (original) => ({
  ...(await original<typeof pagesApi>()),
  getPage: vi.fn(),
  publishPage: vi.fn(),
  unpublishPage: vi.fn(),
}));
vi.mock("@/features/pages/services/page-media.api", () => ({
  getPageMedia: vi.fn(),
  updatePageMedia: vi.fn(),
}));
vi.mock("@/features/pages/components/PageMediaFields", () => ({
  PageMediaFields: ({
    value,
    onChange,
    disabled,
  }: {
    value: PageMediaData;
    onChange: (value: PageMediaData) => void;
    disabled?: boolean;
  }) => (
    <button
      type="button"
      disabled={disabled}
      onClick={() => onChange({ ...value, coverMediaId: "550e8400-e29b-41d4-a716-446655440001" })}
    >
      Choose cover fixture
    </button>
  ),
}));
const date = "2026-01-01T00:00:00.000Z";
const id = "550e8400-e29b-41d4-a716-446655440000";
const login: LoginData = {
  user: { id, email: "admin@example.com", displayName: "Admin", role: "ADMIN" },
  accessToken: "fixture-access-token",
  csrfToken: "fixture-csrf-token",
  expiresIn: 900,
  tokenType: "Bearer",
};
const page: PageDetailData = {
  id,
  title: "Şirketimiz",
  slug: "sirketimiz",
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
let client: QueryClient;
let router: ReturnType<typeof createMemoryRouter>;
function openEditor(pageId: string | null = null) {
  const scope = authStore.getState().session?.scopeId;
  if (!scope) throw new Error("Missing session fixture");
  const close = vi.fn();
  router = createMemoryRouter(
    [
      { path: "/", element: <PageEditor scope={scope} id={pageId} close={close} /> },
      { path: "/other", element: <div>Other page</div> },
    ],
    { initialEntries: ["/"] },
  );
  render(
    <QueryClientProvider client={client}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
  return close;
}
function enterTitle() {
  fireEvent.change(screen.getByLabelText("Title"), { target: { value: page.title } });
}
function save() {
  fireEvent.click(screen.getByRole("button", { name: "Save draft" }));
}
beforeEach(() => {
  vi.resetAllMocks();
  client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
  authStore.getState().acceptSession(authStore.getState().beginTransition(), login);
  vi.mocked(editorApi.createPage).mockResolvedValue({ success: true, data: page });
  vi.mocked(editorApi.updatePageSeo).mockResolvedValue({
    success: true,
    data: { ...page, seoTitle: "SEO title" },
  });
  vi.mocked(mediaApi.getPageMedia).mockResolvedValue({
    success: true,
    data: { coverMediaId: null, ogMediaId: null },
  });
  vi.mocked(pagesApi.getPage).mockResolvedValue({ success: true, data: page });
});
afterEach(() => {
  cleanup();
  router?.dispose();
  client.clear();
  authStore.getState().clearSession(authStore.getState().generation);
  vi.restoreAllMocks();
});
describe("Page editor integration", () => {
  it("generates Turkish slug and creates a draft", async () => {
    openEditor();
    enterTitle();
    expect((screen.getByLabelText("Slug") as HTMLInputElement).value).toBe("sirketimiz");
    save();
    await screen.findByText("Draft saved.");
    expect(editorApi.createPage).toHaveBeenCalledWith({
      title: page.title,
      slug: page.slug,
      body: "",
    });
    expect(editorApi.updatePageSeo).not.toHaveBeenCalled();
  });
  it("retains the manually edited slug when the title changes", () => {
    openEditor();
    enterTitle();
    fireEvent.change(screen.getByLabelText("Slug"), { target: { value: "manual" } });
    fireEvent.change(screen.getByLabelText("Title"), { target: { value: "Changed title" } });
    expect((screen.getByLabelText("Slug") as HTMLInputElement).value).toBe("manual");
  });
  it("reuses a created ID after a definite SEO rejection", async () => {
    openEditor();
    enterTitle();
    fireEvent.change(screen.getByLabelText("SEO title"), { target: { value: "SEO title" } });
    vi.mocked(editorApi.updatePageSeo).mockRejectedValueOnce(
      new ApiError({
        kind: "http",
        code: "RATE_LIMIT_EXCEEDED",
        message: "Request limit",
        status: 429,
      }),
    );
    save();
    await screen.findByText(/Save SEO metadata failed/);
    await waitFor(() =>
      expect(
        (screen.getByRole("button", { name: "Save draft" }) as HTMLButtonElement).disabled,
      ).toBe(false),
    );
    save();
    await screen.findByText("Draft saved.");
    expect(editorApi.createPage).toHaveBeenCalledTimes(1);
    expect(editorApi.updatePageSeo).toHaveBeenLastCalledWith(id, { seoTitle: "SEO title" });
  });
  it("blocks a second POST when the create result is unknown", async () => {
    openEditor();
    enterTitle();
    vi.mocked(editorApi.createPage).mockRejectedValueOnce(new Error("network"));
    save();
    await screen.findByText(/Creation could not be confirmed/);
    await waitFor(() =>
      expect(
        (screen.getByRole("button", { name: "Save draft" }) as HTMLButtonElement).disabled,
      ).toBe(true),
    );
    save();
    expect(editorApi.createPage).toHaveBeenCalledTimes(1);
  });
  it("renders published content read only", async () => {
    vi.mocked(pagesApi.getPage).mockResolvedValueOnce({
      success: true,
      data: { ...page, status: "PUBLISHED", publishedAt: date },
    });
    openEditor(id);
    await screen.findByText("This page is published. Unpublish before editing.");
    expect((screen.getByLabelText("Title") as HTMLInputElement).closest("fieldset")?.disabled).toBe(
      true,
    );
    expect((screen.getByRole("button", { name: "Unpublish" }) as HTMLButtonElement).disabled).toBe(
      false,
    );
  });
  it("asks before discarding unsaved input", () => {
    const close = openEditor();
    enterTitle();
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
    fireEvent.click(screen.getByRole("button", { name: "Back to pages" }));
    expect(confirm).toHaveBeenCalledTimes(1);
    expect(close).not.toHaveBeenCalled();
    confirm.mockReturnValue(true);
    fireEvent.click(screen.getByRole("button", { name: "Back to pages" }));
    expect(close).toHaveBeenCalledTimes(1);
  });
});

vi.mock("@/features/pages/components/PageBuilder", () => ({
  PageBuilder: ({ pageId }: { pageId: string }) => <p>Builder fixture: {pageId}</p>,
}));
describe("Page builder entry", () => {
  it("opens only after the first draft has been saved", async () => {
    openEditor();
    expect(
      (screen.getByRole("button", { name: "Open page builder" }) as HTMLButtonElement).disabled,
    ).toBe(true);
    enterTitle();
    save();
    await screen.findByText("Draft saved.");
    await waitFor(() =>
      expect(
        (screen.getByRole("button", { name: "Open page builder" }) as HTMLButtonElement).disabled,
      ).toBe(false),
    );
    fireEvent.click(screen.getByRole("button", { name: "Open page builder" }));
    expect(screen.getByText("Builder fixture: " + id)).toBeTruthy();
  });
  it("requires saved content before entering the builder", async () => {
    openEditor(id);
    await screen.findByLabelText("Title");
    expect(
      (screen.getByRole("button", { name: "Open page builder" }) as HTMLButtonElement).disabled,
    ).toBe(false);
    fireEvent.change(screen.getByLabelText("Title"), { target: { value: "Unsaved title" } });
    expect(
      (screen.getByRole("button", { name: "Open page builder" }) as HTMLButtonElement).disabled,
    ).toBe(true);
  });
});

type ReadinessReport = Awaited<ReturnType<typeof readinessApi.getPublicationReadiness>>["data"];

function readinessFixture(ready: boolean): ReadinessReport {
  return {
    pageId: id,
    status: "DRAFT",
    canPublish: ready,
    blockLimitExceeded: false,
    locales: {
      en: {
        page: "READY",
        ready: true,
        total: 1,
        completed: 1,
        blocks: [],
      },
      tr: {
        page: ready ? "READY" : "MISSING",
        ready,
        total: 1,
        completed: ready ? 1 : 0,
        blocks: [],
      },
    },
  };
}

describe("localized publication readiness", () => {
  it("checks readiness only when requested", async () => {
    openEditor(id);

    await screen.findByRole("button", {
      name: "Check publication readiness",
    });

    expect(readinessApi.getPublicationReadiness).not.toHaveBeenCalled();
  });

  it("blocks publication until missing content is completed", async () => {
    vi.mocked(readinessApi.getPublicationReadiness)
      .mockResolvedValueOnce({
        success: true,
        data: readinessFixture(false),
      })
      .mockResolvedValueOnce({
        success: true,
        data: readinessFixture(true),
      });

    openEditor(id);

    fireEvent.click(
      await screen.findByRole("button", {
        name: "Check publication readiness",
      }),
    );

    await screen.findByText("Complete the missing or invalid content before publishing.");

    const publish = screen.getByRole("button", {
      name: /^Publish$/,
    }) as HTMLButtonElement;

    expect(publish.disabled).toBe(true);

    fireEvent.click(publish);

    expect(pagesApi.publishPage).not.toHaveBeenCalled();

    fireEvent.click(
      screen.getByRole("button", {
        name: "Refresh readiness",
      }),
    );

    await screen.findByText("All required content is ready.");

    expect(publish.disabled).toBe(false);
  });

  it("does not block unpublish for incomplete legacy pages", async () => {
    vi.mocked(pagesApi.getPage).mockResolvedValue({
      success: true,
      data: {
        ...page,
        status: "PUBLISHED",
        publishedAt: date,
      },
    });

    vi.mocked(readinessApi.getPublicationReadiness).mockResolvedValue({
      success: true,
      data: {
        ...readinessFixture(false),
        status: "PUBLISHED",
        canPublish: false,
      },
    });

    openEditor(id);

    fireEvent.click(
      await screen.findByRole("button", {
        name: "Check publication readiness",
      }),
    );

    await screen.findByText("This page is already published. Unpublish before editing.");

    const unpublish = screen.getByRole("button", {
      name: /^Unpublish$/,
    }) as HTMLButtonElement;

    expect(unpublish.disabled).toBe(false);
  });
});
