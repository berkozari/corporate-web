// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { LoginData, PageDetailData, PageTranslationData } from "@corporate-web/contracts";
import { PageTranslationManager } from "@/features/pages/components/PageTranslationManager";
import * as api from "@/features/pages/services/translations.api";
import * as pagesApi from "@/features/pages/services/pages.api";
import { authStore } from "@/stores/auth.store";

vi.mock("@/features/pages/services/translations.api", async (original) => ({
  ...(await original<typeof api>()),
  listTranslations: vi.fn(),
  createTranslation: vi.fn(),
  replaceTranslation: vi.fn(),
  deleteTranslation: vi.fn(),
}));

vi.mock("@/features/pages/services/pages.api", async (original) => ({
  ...(await original<typeof pagesApi>()),
  getPage: vi.fn(),
}));

const id = "550e8400-e29b-41d4-a716-446655440000";
const date = "2026-01-01T00:00:00.000Z";

const login: LoginData = {
  user: {
    id,
    email: "admin@example.com",
    displayName: "Admin",
    role: "ADMIN",
  },
  accessToken: "fixture-access-token",
  csrfToken: "fixture-csrf-token",
  expiresIn: 900,
  tokenType: "Bearer",
};

const page: PageDetailData = {
  id,
  title: "About us",
  slug: "about-us",
  body: "Original body",
  status: "DRAFT",
  seoTitle: null,
  seoDescription: null,
  createdById: id,
  updatedById: id,
  publishedAt: null,
  createdAt: date,
  updatedAt: date,
};

const translation: PageTranslationData = {
  pageId: id,
  locale: "tr",
  title: "Hakkımızda",
  slug: "hakkimizda",
  body: "Türkçe içerik",
  seoTitle: null,
  seoDescription: null,
  createdAt: date,
  updatedAt: date,
};

let client: QueryClient;
let rows: PageTranslationData[];

function open(scopeOverride?: string) {
  const scope = scopeOverride ?? authStore.getState().session?.scopeId;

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
      <PageTranslationManager {...props} />
    </QueryClientProvider>,
  );

  return props;
}

function button(name: string) {
  return screen.getByRole("button", { name }) as HTMLButtonElement;
}

function enterTitle(title: string) {
  fireEvent.change(screen.getByLabelText("Translation title"), {
    target: { value: title },
  });
}

beforeEach(() => {
  vi.resetAllMocks();

  client = new QueryClient({
    defaultOptions: {
      queries: { retry: false, gcTime: 0 },
    },
  });

  authStore.getState().acceptSession(authStore.getState().beginTransition(), login);

  rows = [];

  vi.mocked(pagesApi.getPage).mockResolvedValue({
    success: true,
    data: page,
  });

  vi.mocked(api.listTranslations).mockImplementation(async () => ({
    success: true,
    data: [...rows],
  }));

  vi.spyOn(window, "confirm").mockReturnValue(true);
});

afterEach(() => {
  cleanup();
  client.clear();

  authStore.getState().clearSession(authStore.getState().generation);

  vi.restoreAllMocks();
});

describe("page translation manager", () => {
  it("shows missing translations and original content", async () => {
    open();

    await screen.findByText("Missing translation");

    fireEvent.click(button("English (EN)"));

    expect(screen.getByText("Original content")).toBeTruthy();
    expect(screen.getByText("Original body")).toBeTruthy();
  });

  it("creates a translation with an automatically generated slug", async () => {
    vi.mocked(api.createTranslation).mockImplementation(async (_id, _locale, input) => {
      const row = { ...translation, ...input };
      rows = [row];

      return { success: true, data: row };
    });

    const props = open();

    await screen.findByText("Missing translation");

    fireEvent.click(button("Create translation"));
    enterTitle("Şirketimiz Hakkında");

    expect((screen.getByLabelText("Localized slug") as HTMLInputElement).value).toBe(
      "sirketimiz-hakkinda",
    );

    fireEvent.click(button("Save translation"));

    await screen.findByText("Translation saved.");
    await screen.findByText("Translation exists");

    expect(api.createTranslation).toHaveBeenCalledWith(id, "tr", {
      title: "Şirketimiz Hakkında",
      slug: "sirketimiz-hakkinda",
      body: "",
      seoTitle: null,
      seoDescription: null,
    });

    expect(api.createTranslation).toHaveBeenCalledTimes(1);
    expect(props.onEditingChange).toHaveBeenCalledWith(true);
    expect(props.onEditingChange).toHaveBeenLastCalledWith(false);
  });

  it("updates an existing translation without changing its slug", async () => {
    rows = [translation];

    vi.mocked(api.replaceTranslation).mockImplementation(async (_id, _locale, input) => {
      const row = { ...translation, ...input };
      rows = [row];

      return { success: true, data: row };
    });

    open();

    await screen.findByText("Translation exists");

    fireEvent.click(button("Edit translation"));
    enterTitle("Yeni başlık");
    fireEvent.click(button("Save translation"));

    await screen.findByText("Translation saved.");
    await screen.findByText("Yeni başlık");

    expect(api.replaceTranslation).toHaveBeenCalledWith(id, "tr", {
      title: "Yeni başlık",
      slug: "hakkimizda",
      body: "Türkçe içerik",
      seoTitle: null,
      seoDescription: null,
    });

    expect(api.createTranslation).not.toHaveBeenCalled();
  });

  it("does not submit invalid translation content", async () => {
    open();

    await screen.findByText("Missing translation");

    fireEvent.click(button("Create translation"));
    enterTitle("Hakkımızda");

    fireEvent.change(screen.getByLabelText("Localized slug"), {
      target: { value: "admin" },
    });

    fireEvent.click(button("Save translation"));

    expect(
      screen.getByText("Invalid translation. Review the title, slug, body and SEO fields."),
    ).toBeTruthy();

    expect(api.createTranslation).not.toHaveBeenCalled();
  });

  it("disables translation writes for published pages", async () => {
    rows = [translation];

    vi.mocked(pagesApi.getPage).mockResolvedValue({
      success: true,
      data: {
        ...page,
        status: "PUBLISHED",
        publishedAt: date,
      },
    });

    open();

    await screen.findByText("Translation exists");

    expect(button("Edit translation").disabled).toBe(true);
    expect(button("Delete translation").disabled).toBe(true);

    expect(api.replaceTranslation).not.toHaveBeenCalled();
    expect(api.deleteTranslation).not.toHaveBeenCalled();
  });

  it("deletes a translation after confirmation", async () => {
    rows = [translation];

    vi.mocked(api.deleteTranslation).mockImplementation(async () => {
      rows = [];
      return undefined;
    });

    open();

    await screen.findByText("Translation exists");

    fireEvent.click(button("Delete translation"));

    await screen.findByText("Translation deleted.");
    await screen.findByText("Missing translation");

    expect(window.confirm).toHaveBeenCalled();
    expect(api.deleteTranslation).toHaveBeenCalledWith(id, "tr");
  });

  it("does not automatically retry uncertain mutations", async () => {
    vi.mocked(api.createTranslation).mockRejectedValue(new Error("Network failure"));

    open();

    await screen.findByText("Missing translation");

    fireEvent.click(button("Create translation"));
    enterTitle("Hakkımızda");
    fireEvent.click(button("Save translation"));

    await screen.findByText(
      "The operation could not be confirmed. Review saved data before retrying.",
    );

    expect(api.createTranslation).toHaveBeenCalledTimes(1);
    expect(button("Save translation").disabled).toBe(true);
  });

  it("discards unsaved translation edits only after confirmation", async () => {
    const props = open();

    await screen.findByText("Missing translation");

    fireEvent.click(button("Create translation"));
    enterTitle("Unsaved title");

    vi.mocked(window.confirm).mockReturnValue(false);
    fireEvent.click(button("Cancel translation edit"));

    expect(screen.getByLabelText("Translation title")).toBeTruthy();

    vi.mocked(window.confirm).mockReturnValue(true);
    fireEvent.click(button("Cancel translation edit"));

    await waitFor(() => {
      expect(screen.queryByLabelText("Translation title")).toBeNull();
    });

    expect(props.onEditingChange).toHaveBeenLastCalledWith(false);
    expect(api.createTranslation).not.toHaveBeenCalled();
  });

  it("does not fetch translations for a different session scope", () => {
    open("different-session-scope");

    expect(api.listTranslations).not.toHaveBeenCalled();
    expect(pagesApi.getPage).not.toHaveBeenCalled();
  });
});
