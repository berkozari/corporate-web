// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  createDefaultPageBlock,
  pageBlockContentSchema,
  type PageDetailData,
  type PageBlockDataResponse,
} from "@corporate-web/contracts";
import { PagePreview } from "@/features/pages/components/PagePreview";
import { authStore } from "@/stores/auth.store";

const requestPreview = vi.hoisted(() => vi.fn());
vi.mock("@/features/media/services/media.api", () => ({
  getPreview: requestPreview,
  mediaKeys: {
    preview: (scope: string, id: string, variant: string) => ["media", scope, id, variant],
  },
}));
const date = "2026-01-01T00:00:00.000Z";
const id = "550e8400-e29b-41d4-a716-446655440000";
const mediaId = "550e8400-e29b-41d4-a716-446655440099";
const page: PageDetailData = {
  id,
  title: "Example page",
  slug: "example",
  body: "Legacy text",
  status: "DRAFT",
  seoTitle: null,
  seoDescription: null,
  createdById: id,
  updatedById: id,
  publishedAt: null,
  createdAt: date,
  updatedAt: date,
};
function row(position: number, content: unknown, isEnabled = true): PageBlockDataResponse {
  return {
    id: `550e8400-e29b-41d4-a716-${String(position + 1).padStart(12, "0")}`,
    pageId: id,
    position,
    isEnabled,
    content: pageBlockContentSchema.parse(content),
    createdAt: date,
    updatedAt: date,
  };
}
let client: QueryClient | undefined;
function open(blocks: PageBlockDataResponse[]) {
  authStore.getState().acceptSession(authStore.getState().beginTransition(), {
    user: { id, email: "admin@example.com", displayName: "Admin", role: "ADMIN" },
    accessToken: "fixture-access-token",
    csrfToken: "fixture-csrf-token",
    expiresIn: 900,
    tokenType: "Bearer",
  });
  const scope = authStore.getState().session?.scopeId;
  if (!scope) throw new Error("Missing session");
  client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
  render(
    <QueryClientProvider client={client}>
      <PagePreview page={page} blocks={blocks} scope={scope} />
    </QueryClientProvider>,
  );
}
afterEach(() => {
  cleanup();
  client?.clear();
  requestPreview.mockReset();
  authStore.getState().clearSession(authStore.getState().generation);
});
describe("Page preview canvas", () => {
  it("orders enabled blocks, preserves input order and flags incomplete content", () => {
    const blocks = [
      row(2, createDefaultPageBlock("SPACER")),
      row(0, createDefaultPageBlock("HERO")),
      row(1, createDefaultPageBlock("FAQ"), false),
    ];
    open(blocks);
    const canvas = within(screen.getByRole("article", { name: "Preview canvas" }));
    expect(
      canvas.getAllByRole("region").map((element) => element.getAttribute("aria-label")),
    ).toEqual(["1. Hero", "3. Spacer"]);
    expect(canvas.getByText("Incomplete block: Hero")).toBeTruthy();
    expect(canvas.queryByText("Incomplete block: FAQ")).toBeNull();
    expect(blocks.map((block) => block.position)).toEqual([2, 0, 1]);
  });
  it("renders all nine block kinds and displays text and link destinations without HTML or navigation", () => {
    open([
      row(0, {
        type: "HERO",
        schemaVersion: 1,
        data: {
          title: "Welcome",
          description: "Hello",
          mediaId: null,
          button: { label: "Contact", href: "/contact" },
        },
      }),
      row(1, {
        type: "RICH_TEXT",
        schemaVersion: 1,
        data: {
          sections: [
            { kind: "HEADING_2", text: "Rich heading" },
            { kind: "PARAGRAPH", text: "<script>unsafe</script>" },
          ],
        },
      }),
      row(2, {
        type: "IMAGE",
        schemaVersion: 1,
        data: { mediaId: null, altText: "Photo", caption: "Image caption" },
      }),
      row(3, {
        type: "GALLERY",
        schemaVersion: 1,
        data: {
          images: [{ mediaId, altText: "Gallery photo", caption: "Gallery caption" }],
          columns: 3,
        },
      }),
      row(4, {
        type: "FEATURES",
        schemaVersion: 1,
        data: {
          title: "Features title",
          items: [{ title: "Feature one", description: "Details", mediaId: null }],
        },
      }),
      row(5, {
        type: "CTA",
        schemaVersion: 1,
        data: {
          title: "Get in touch",
          description: "Today",
          button: { label: "Visit", href: "https://example.com/" },
        },
      }),
      row(6, {
        type: "FAQ",
        schemaVersion: 1,
        data: { title: "Questions", items: [{ question: "Question one?", answer: "Answer one" }] },
      }),
      row(7, {
        type: "STATISTICS",
        schemaVersion: 1,
        data: { title: "Numbers", items: [{ value: "42", label: "Projects" }] },
      }),
      row(8, createDefaultPageBlock("SPACER")),
    ]);
    const canvas = within(screen.getByRole("article", { name: "Preview canvas" }));
    expect(canvas.getAllByRole("region")).toHaveLength(9);
    for (const text of [
      "Welcome",
      "Rich heading",
      "<script>unsafe</script>",
      "Image caption",
      "Gallery caption",
      "Feature one",
      "Get in touch",
      "Question one?",
      "42",
      "Legacy text",
      "Destination: /contact",
    ])
      expect(canvas.getByText(text)).toBeTruthy();
    expect(canvas.queryByRole("link")).toBeNull();
    expect(document.querySelector("article script")).toBeNull();
    expect(requestPreview).not.toHaveBeenCalled();
  });
  it("loads media only on demand and allows retry after an image error", async () => {
    requestPreview.mockResolvedValue({ url: "https://example.com/preview.webp", expiresAt: date });
    open([
      row(0, {
        type: "IMAGE",
        schemaVersion: 1,
        data: { mediaId, altText: "Product photo", caption: "Caption" },
      }),
    ]);
    expect(requestPreview).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Load image" }));
    const img = await screen.findByRole("img", { name: "Product photo" });
    expect(img.getAttribute("referrerpolicy")).toBe("no-referrer");
    expect(requestPreview).toHaveBeenCalledWith(mediaId, "MEDIUM", expect.anything());
    fireEvent.error(img);
    expect(screen.getByText("Image unavailable.")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Reload image" }));
    await screen.findByRole("img", { name: "Product photo" });
    expect(requestPreview).toHaveBeenCalledTimes(2);
  });
  it("supports an empty canvas and width switching", () => {
    open([]);
    expect(screen.getByText("No enabled blocks to preview.")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Tablet" }));
    expect(screen.getByRole("button", { name: "Tablet" }).getAttribute("aria-pressed")).toBe(
      "true",
    );
    expect(screen.getByRole("article", { name: "Preview canvas" }).className).toContain(
      "max-w-3xl",
    );
  });
});
