// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  createDefaultPageBlock,
  pageBlockContentSchema,
  type PageBlockKind,
} from "@corporate-web/contracts";
import { BlockConfigurationForm } from "@/features/pages/components/BlockConfigurationForm";

const mediaId = "550e8400-e29b-41d4-a716-446655440001";
vi.mock("@/features/media/components/MediaPicker", () => ({
  MediaPicker: ({ onSelect }: { onSelect: (ids: string[]) => void }) => (
    <button type="button" onClick={() => onSelect([mediaId])}>
      Choose fixture image
    </button>
  ),
}));
afterEach(cleanup);
function open(type: PageBlockKind) {
  const save = vi.fn();
  const cancel = vi.fn();
  render(
    <BlockConfigurationForm
      initial={createDefaultPageBlock(type)}
      disabled={false}
      busy={false}
      stale={false}
      onSave={save}
      onCancel={cancel}
    />,
  );
  return { save, cancel };
}
const click = (name: string) => fireEvent.click(screen.getByRole("button", { name }));
const change = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
function chooseImage(name: string) {
  click(name);
  click("Choose fixture image");
}
function saveContent(save: ReturnType<typeof vi.fn>, type: PageBlockKind) {
  click("Save content");
  expect(save).toHaveBeenCalledTimes(1);
  const content = pageBlockContentSchema.parse(save.mock.calls[0]?.[0]);
  expect(content.type).toBe(type);
  return content.data;
}

describe("Block configuration forms", () => {
  it("edits hero and selects an existing image", () => {
    const { save } = open("HERO");
    change("Title", "Welcome");
    chooseImage("Select hero image");
    expect(saveContent(save, "HERO")).toMatchObject({ title: "Welcome", mediaId });
  });
  it("adds and removes typed rich text sections", () => {
    const { save } = open("RICH_TEXT");
    click("Add section");
    change("Section 2 kind", "HEADING_2");
    change("Section 2 text", "About us");
    click("Remove section 1");
    expect(saveContent(save, "RICH_TEXT")).toEqual({
      sections: [{ kind: "HEADING_2", text: "About us" }],
    });
  });
  it("configures image metadata", () => {
    const { save } = open("IMAGE");
    chooseImage("Select image");
    change("Alternative text", "Office");
    change("Caption", "Our office");
    expect(saveContent(save, "IMAGE")).toEqual({
      mediaId,
      altText: "Office",
      caption: "Our office",
    });
  });
  it("configures gallery columns and rejects duplicate media", () => {
    const { save } = open("GALLERY");
    change("Columns", "4");
    chooseImage("Select gallery image to add");
    chooseImage("Select gallery image to add");
    click("Save content");
    expect(save).not.toHaveBeenCalled();
    expect(screen.getByText(/Duplicate gallery media/)).toBeTruthy();
    click("Remove image 2");
    expect(saveContent(save, "GALLERY")).toMatchObject({ columns: 4, images: [{ mediaId }] });
  });
  it("edits feature rows", () => {
    const { save } = open("FEATURES");
    click("Add feature");
    change("Feature 1 title", "Fast");
    change("Feature 1 description", "Quick service");
    chooseImage("Select feature image 1");
    expect(saveContent(save, "FEATURES")).toMatchObject({
      items: [{ title: "Fast", description: "Quick service", mediaId }],
    });
  });
  it("rejects unsafe button links and accepts a valid internal path", () => {
    const { save } = open("CTA");
    change("Title", "Contact");
    fireEvent.click(screen.getByLabelText("Include button"));
    change("Button label", "Contact us");
    change("Button link", "javascript:alert(1)");
    click("Save content");
    expect(save).not.toHaveBeenCalled();
    expect(screen.getByText(/Use a canonical internal path or HTTPS URL/)).toBeTruthy();
    change("Button link", "/contact");
    expect(saveContent(save, "CTA")).toMatchObject({
      button: { label: "Contact us", href: "/contact" },
    });
  });
  it("edits FAQ rows", () => {
    const { save } = open("FAQ");
    click("Add FAQ item");
    change("Question 1", "When?");
    change("Answer 1", "Monday");
    expect(saveContent(save, "FAQ")).toMatchObject({
      items: [{ question: "When?", answer: "Monday" }],
    });
  });
  it("edits statistics rows", () => {
    const { save } = open("STATISTICS");
    click("Add statistic");
    change("Statistic 1 value", "100+");
    change("Statistic 1 label", "Customers");
    expect(saveContent(save, "STATISTICS")).toMatchObject({
      items: [{ value: "100+", label: "Customers" }],
    });
  });
  it("edits spacer sizes", () => {
    const { save } = open("SPACER");
    change("Size", "LG");
    expect(saveContent(save, "SPACER")).toEqual({ size: "LG" });
  });
  it("allows structurally valid incomplete content to be saved", () => {
    const { save } = open("HERO");
    change("Description", "Draft description");
    expect(screen.getByText(/Incomplete content/)).toBeTruthy();
    expect(saveContent(save, "HERO")).toMatchObject({
      title: "",
      description: "Draft description",
    });
  });
  it("can cancel without saving", () => {
    const { save, cancel } = open("SPACER");
    change("Size", "XL");
    click("Cancel content edit");
    expect(cancel).toHaveBeenCalledTimes(1);
    expect(save).not.toHaveBeenCalled();
  });
});

describe("Localized block configuration", () => {
  it("allows unchanged content when creating a translation", () => {
    const initial = createDefaultPageBlock("SPACER");
    const save = vi.fn();

    render(
      <BlockConfigurationForm
        initial={initial}
        allowUnchanged
        disabled={false}
        busy={false}
        stale={false}
        onSave={save}
        onCancel={vi.fn()}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "Save content" }));

    expect(save).toHaveBeenCalledTimes(1);
    expect(save).toHaveBeenCalledWith(initial);
  });

  it("keeps unchanged original content read-only for saving", () => {
    const save = vi.fn();

    render(
      <BlockConfigurationForm
        initial={createDefaultPageBlock("SPACER")}
        disabled={false}
        busy={false}
        stale={false}
        onSave={save}
        onCancel={vi.fn()}
      />,
    );

    const button = screen.getByRole("button", { name: "Save content" }) as HTMLButtonElement;

    expect(button.disabled).toBe(true);
    fireEvent.click(button);
    expect(save).not.toHaveBeenCalled();
  });
});
