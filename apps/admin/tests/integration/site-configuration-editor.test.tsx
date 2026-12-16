// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, it, expect, vi } from "vitest";
import { SiteConfigurationEditor } from "@/features/site-configuration/components/SiteConfigurationEditor";
import { saveSiteConfiguration } from "@/features/site-configuration/services/site-configuration.api";
vi.mock("@/features/site-configuration/services/site-configuration.api", () => ({
  saveSiteConfiguration: vi.fn(),
}));
vi.mock("@/features/corporate-content/utils/content-editor", () => ({ activeScope: () => true }));
vi.mock("@/features/media/components/MediaPicker", () => ({
  MediaPicker: ({
    onSelect,
    onClose,
  }: {
    onSelect: (ids: string[]) => void;
    onClose: () => void;
  }) => (
    <button
      onClick={() => {
        onSelect(["550e8400-e29b-41d4-a716-446655440000"]);
        onClose();
      }}
    >
      Choose fixture
    </button>
  ),
}));
const renderEditor = () =>
  render(
    <SiteConfigurationEditor
      initial={{ version: 0, configuration: null }}
      scope="fixture"
      onReload={vi.fn()}
    />,
  );
function names() {
  fireEvent.change(screen.getByLabelText("Site name (EN)"), { target: { value: "Company" } });
  fireEvent.change(screen.getByLabelText("Site name (TR)"), { target: { value: "Şirket" } });
}
beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(saveSiteConfiguration).mockImplementation(async (input) => ({
    version: input.expectedVersion + 1,
    configuration: input.configuration,
  }));
});
afterEach(cleanup);
describe("Site configuration editor", () => {
  it("rejects missing bilingual names", () => {
    renderEditor();
    fireEvent.click(screen.getByRole("button", { name: "Save configuration" }));
    expect(screen.getByRole("alert").textContent).toContain("Invalid configuration");
    expect(saveSiteConfiguration).not.toHaveBeenCalled();
  });
  it("saves version, localized names and selected media", async () => {
    renderEditor();
    names();
    fireEvent.click(screen.getByRole("button", { name: "Select logo" }));
    fireEvent.click(screen.getByRole("button", { name: "Choose fixture" }));
    fireEvent.click(screen.getByRole("button", { name: "Save configuration" }));
    await screen.findByText("Configuration saved.");
    expect(saveSiteConfiguration).toHaveBeenCalledWith(
      expect.objectContaining({
        expectedVersion: 0,
        configuration: expect.objectContaining({
          branding: expect.objectContaining({
            logoMediaId: "550e8400-e29b-41d4-a716-446655440000",
          }),
        }),
      }),
    );
    expect(screen.getByText("Version 1")).toBeTruthy();
  });
  it("blocks repeat save after an unconfirmed request", async () => {
    vi.mocked(saveSiteConfiguration).mockRejectedValue(new Error("private detail"));
    renderEditor();
    names();
    fireEvent.click(screen.getByRole("button", { name: "Save configuration" }));
    await waitFor(() =>
      expect(screen.getByRole("alert").textContent).toContain("Reload before another change"),
    );
    expect(
      screen.getByRole("button", { name: "Save configuration" }).closest("fieldset")?.disabled,
    ).toBe(true);
    expect(screen.queryByText("private detail")).toBeNull();
  });
});
