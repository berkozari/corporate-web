// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { NavigationMenu } from "@corporate-web/contracts";
import { MenuEditor } from "@/features/navigation/components/MenuEditor";
import { saveMenu } from "@/features/navigation/services/navigation.api";
vi.mock("@/features/navigation/services/navigation.api", () => ({ saveMenu: vi.fn() }));
vi.mock("@/features/corporate-content/utils/content-editor", () => ({ activeScope: () => true }));
const fixture: NavigationMenu = {
  id: "550e8400-e29b-41d4-a716-446655440000",
  location: "HEADER",
  name: "Header",
  isEnabled: false,
  version: 0,
  items: [],
};
beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(saveMenu).mockResolvedValue({ ...fixture, version: 1 });
});
afterEach(cleanup);
describe("Navigation editor", () => {
  it("saves the complete tree and current version", async () => {
    const close = vi.fn();
    render(<MenuEditor menu={fixture} scope="fixture" onClose={close} />);
    fireEvent.click(screen.getByRole("button", { name: "Add item" }));
    fireEvent.change(screen.getByLabelText("English label"), { target: { value: "Company" } });
    fireEvent.change(screen.getByLabelText("Turkish label"), { target: { value: "Şirket" } });
    fireEvent.click(screen.getByRole("button", { name: "Save changes" }));
    await waitFor(() => expect(close).toHaveBeenCalledTimes(1));
    expect(saveMenu).toHaveBeenCalledWith(
      fixture.id,
      expect.objectContaining({
        version: 0,
        items: [
          expect.objectContaining({ label: "Company", labelTr: "Şirket", targetType: "GROUP" }),
        ],
      }),
    );
  });
  it("rejects an incomplete item before saving", () => {
    render(<MenuEditor menu={fixture} scope="fixture" onClose={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: "Add item" }));
    fireEvent.click(screen.getByRole("button", { name: "Save changes" }));
    expect(screen.getByRole("alert").textContent).toContain("Invalid menu");
    expect(saveMenu).not.toHaveBeenCalled();
  });
  it("locks the editor after an unconfirmed save", async () => {
    vi.mocked(saveMenu).mockRejectedValue(new Error("private error"));
    render(<MenuEditor menu={fixture} scope="fixture" onClose={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: "Save changes" }));
    await screen.findByText(/Reload before another change/);
    expect(screen.getByRole("button", { name: "Save changes" }).closest("fieldset")?.disabled).toBe(
      true,
    );
    expect(screen.queryByText("private error")).toBeNull();
  });
});
