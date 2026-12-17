// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { submissionConfig } from "@/features/contact-career/services/submission-config";
import { SubmissionForm } from "@/features/contact-career/components/SubmissionForm";

const id = "550e8400-e29b-41d4-a716-446655440000";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

const config = {
  origin: "http://127.0.0.1:4000",
  version: "fixture-v1",
  notice: "Synthetic notice for local tests only.",
};
function fillContact() {
  fireEvent.change(screen.getByLabelText("Full name"), { target: { value: "Fixture Visitor" } });
  fireEvent.change(screen.getByLabelText("Email"), {
    target: { value: "fixture@example.invalid" },
  });
  fireEvent.change(screen.getByLabelText("Subject"), { target: { value: "Fixture subject" } });
  fireEvent.change(screen.getByLabelText("Message"), { target: { value: "Fixture message" } });
  fireEvent.click(screen.getByLabelText("I have read the privacy notice."));
}
describe("Public submission form", () => {
  it("requires explicit configuration and rejects an unsafe API origin", () => {
    vi.stubEnv("PUBLIC_SUBMISSIONS_ENABLED", "false");
    expect(submissionConfig("contact", "en")).toBeNull();
    vi.stubEnv("PUBLIC_SUBMISSIONS_ENABLED", "true");
    vi.stubEnv("CONTACT_PRIVACY_NOTICE_VERSION", "fixture-v1");
    vi.stubEnv("CONTACT_PRIVACY_NOTICE_EN", "Synthetic test notice");
    vi.stubEnv("PUBLIC_SUBMISSION_API_ORIGIN", "http://untrusted.example.invalid");
    expect(submissionConfig("contact", "en")).toBeNull();
    vi.stubEnv("PUBLIC_SUBMISSION_API_ORIGIN", "http://127.0.0.1:4000");
    expect(submissionConfig("contact", "en")?.version).toBe("fixture-v1");
  });
  it("renders the Turkish application form and requires a PDF", () => {
    render(<SubmissionForm locale="tr" config={config} jobId={id} />);
    expect(screen.getByLabelText("CV (PDF, en fazla 5 MiB)").getAttribute("accept")).toBe(
      "application/pdf,.pdf",
    );
    expect(screen.getByLabelText("Aydınlatma metnini okudum.")).toBeTruthy();
  });
  it("sends only the validated request to the configured API", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(
        new Response(JSON.stringify({ success: true, data: { accepted: true } }), { status: 201 }),
      );
    vi.stubGlobal("fetch", fetchMock);
    render(<SubmissionForm locale="en" config={config} />);
    fillContact();
    fireEvent.click(screen.getByRole("button", { name: "Send" }));
    const status = await screen.findByRole("status");
    expect(status.textContent).toBe("Your submission has been received.");
    await waitFor(() => {
      expect(document.activeElement).toBe(status);
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, options] = fetchMock.mock.calls[0] ?? [];
    expect(String(url)).toBe(`${config.origin}/api/v1/public/contact`);
    expect(options.credentials).toBe("omit");
    expect(JSON.parse(options.body)).toMatchObject({
      privacyNoticeVersion: "fixture-v1",
      privacyNoticeAcknowledged: true,
      website: "",
      phone: null,
    });
  });
  it("rejects missing acknowledgment before network access", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    render(<SubmissionForm locale="en" config={config} />);
    fillContact();
    fireEvent.click(screen.getByLabelText("I have read the privacy notice."));
    const button = screen.getByRole("button", { name: "Send" });
    fireEvent.submit(button.closest("form")!);
    await screen.findByRole("alert");
    expect(fetchMock).not.toHaveBeenCalled();
  });
  it("locks a form after an unconfirmed request without showing raw errors", async () => {
    const fetchMock = vi.fn().mockRejectedValue(new Error("secret internal data"));
    vi.stubGlobal("fetch", fetchMock);
    render(<SubmissionForm locale="en" config={config} />);
    fillContact();
    fireEvent.click(screen.getByRole("button", { name: "Send" }));
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toMatch(/could not be confirmed/);
    await waitFor(() => {
      expect(document.activeElement).toBe(alert);
    });
    expect(
      screen.getByRole<HTMLButtonElement>("button", { name: "Send" }).closest("fieldset")?.disabled,
    ).toBe(true);
    expect(screen.queryByText("secret internal data")).toBeNull();
  });
});
