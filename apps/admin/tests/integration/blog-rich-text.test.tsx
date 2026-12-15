// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { BlogRichTextEditor } from "@/features/blog/components/BlogRichTextEditor";
// Test-only import of the actual public renderer, not a production cross-app dependency.
import { BlogRichText } from "../../../web/src/features/blog/components/BlogRichText";

const document = {
  type: "doc",
  content: [{ type: "paragraph", content: [{ type: "text", text: "Merhaba" }] }],
};
const invalid = {
  type: "doc",
  content: [
    {
      type: "paragraph",
      content: [
        {
          type: "text",
          text: "Bad",
          marks: [{ type: "link", attrs: { href: "javascript:alert(1)" } }],
        },
      ],
    },
  ],
};
beforeAll(() => {
  // jsdom has no layout engine; ProseMirror scroll/focus reads range geometry.
  if (!Range.prototype.getClientRects)
    Object.defineProperty(Range.prototype, "getClientRects", {
      configurable: true,
      value: () => Object.assign([], { item: () => null }),
    });
  if (!Range.prototype.getBoundingClientRect)
    Object.defineProperty(Range.prototype, "getBoundingClientRect", {
      configurable: true,
      value: () => new DOMRect(),
    });
});
afterEach(cleanup);

describe("Tiptap blog editor and safe rendering", () => {
  it("loads the existing document in a real editor without emitting a save", async () => {
    const change = vi.fn();
    render(<BlogRichTextEditor initialDocument={document} onChange={change} />);
    const input = await screen.findByRole("textbox", { name: "Blog content" });
    expect(input.textContent).toBe("Merhaba");
    expect(input.getAttribute("contenteditable")).toBe("true");
    expect(change).not.toHaveBeenCalled();
  });
  it("applies a heading and emits validated JSON", async () => {
    const change = vi.fn();
    render(<BlogRichTextEditor initialDocument={document} onChange={change} />);
    await screen.findByRole("textbox", { name: "Blog content" });
    fireEvent.click(screen.getByRole("button", { name: "Heading 2" }));
    await waitFor(() =>
      expect(change).toHaveBeenLastCalledWith({
        valid: true,
        document: {
          type: "doc",
          content: [
            { type: "heading", attrs: { level: 2 }, content: [{ type: "text", text: "Merhaba" }] },
          ],
        },
      }),
    );
  });
  it("pastes plain text without constructing elements from clipboard HTML", async () => {
    const change = vi.fn();
    render(<BlogRichTextEditor initialDocument={{ type: "doc", content: [] }} onChange={change} />);
    const input = await screen.findByRole("textbox", { name: "Blog content" });
    const literal = "<img src=x onerror=alert(1)>";
    fireEvent.paste(input, {
      clipboardData: {
        getData: (format: string) =>
          format === "text/plain" ? literal : "<img src=x onerror=alert(1)>",
      },
    });
    await waitFor(() =>
      expect(change).toHaveBeenLastCalledWith({
        valid: true,
        document: {
          type: "doc",
          content: [{ type: "paragraph", content: [{ type: "text", text: literal }] }],
        },
      }),
    );
    expect(input.querySelector("img")).toBeNull();
  });
  it("does not open invalid legacy content in the editor", () => {
    const change = vi.fn();
    render(<BlogRichTextEditor initialDocument={invalid} onChange={change} />);
    expect(screen.getByRole("alert").textContent).toContain("Unsupported");
    expect(screen.queryByRole("textbox", { name: "Blog content" })).toBeNull();
    expect(change).not.toHaveBeenCalled();
  });
  it("disables editing for a read-only session", async () => {
    render(<BlogRichTextEditor initialDocument={document} onChange={vi.fn()} disabled />);
    expect(
      (await screen.findByRole("textbox", { name: "Blog content" })).getAttribute(
        "contenteditable",
      ),
    ).toBe("false");
    expect(
      (screen.getByRole("button", { name: "Bold" }).closest("fieldset") as HTMLFieldSetElement)
        .disabled,
    ).toBe(true);
  });
  it("renders markup-looking text as text and permits safe links", () => {
    const literal = '<img src=x onerror="alert(1)">';
    const { container } = render(
      <BlogRichText
        document={{
          type: "doc",
          content: [
            { type: "heading", attrs: { level: 2 }, content: [{ type: "text", text: "Heading" }] },
            {
              type: "paragraph",
              content: [
                { type: "text", text: literal },
                {
                  type: "text",
                  text: "Read more",
                  marks: [{ type: "link", attrs: { href: "/en/blog" } }, { type: "bold" }],
                },
              ],
            },
          ],
        }}
      />,
    );
    expect(screen.getByRole("heading", { level: 2 }).textContent).toBe("Heading");
    expect(screen.getByText(literal).textContent).toContain(literal);
    expect(screen.getByRole("link", { name: "Read more" }).getAttribute("href")).toBe("/en/blog");
    expect(container.querySelector("img")).toBeNull();
  });
  it("fails closed when persisted JSON violates policy", () => {
    const { container } = render(<BlogRichText document={invalid} />);
    expect(container.childElementCount).toBe(0);
  });
});
