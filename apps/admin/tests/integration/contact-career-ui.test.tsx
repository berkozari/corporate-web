// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createMemoryRouter, RouterProvider } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { LoginData } from "@corporate-web/contracts";
import { ContactCareerPage } from "@/pages/contact-career/ContactCareerPage";
import { authStore } from "@/stores/auth.store";
import { hasPermissions, permissions } from "@/features/auth/utils/permissions";
import * as api from "@/features/contact-career/services/contact-career.api";
vi.mock("@/features/contact-career/services/contact-career.api", async (original) => ({
  ...(await original<typeof api>()),
  listManagement: vi.fn(),
  getInbox: vi.fn(),
  getNotes: vi.fn(),
  getEvents: vi.fn(),
  changeInboxStatus: vi.fn(),
  addNote: vi.fn(),
  downloadCv: vi.fn(),
  getJob: vi.fn(),
}));
const id = "550e8400-e29b-41d4-a716-446655440000",
  date = "2026-12-16T00:00:00.000Z";
const login: LoginData = {
  user: { id, email: "admin@example.invalid", displayName: "Admin", role: "ADMIN" },
  accessToken: "fixture-token",
  csrfToken: "fixture-csrf",
  expiresIn: 900,
  tokenType: "Bearer",
};
const pagination = {
  page: 1,
  limit: 20,
  total: 1,
  totalPages: 1,
  hasNextPage: false,
  hasPreviousPage: false,
};
const identity = {
  id,
  fullName: "Fixture Applicant",
  email: "fixture@example.invalid",
  phone: null,
  locale: "en" as const,
  version: 0,
  createdAt: date,
  updatedAt: date,
  privacyNoticeVersion: "fixture-v1",
  privacyAcknowledgedAt: date,
};
const contact = {
  ...identity,
  status: "NEW" as const,
  subject: "Fixture subject",
  message: "Private fixture message",
};
const application = {
  ...identity,
  status: "NEW" as const,
  jobId: id,
  coverLetter: "Fixture cover",
  document: { status: "QUARANTINED" as const, sizeBytes: 1024, scannedAt: null },
};
function mount(kind: api.ManagementKind) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const router = createMemoryRouter([{ path: "/", element: <ContactCareerPage kind={kind} /> }]);
  return render(
    <QueryClientProvider client={client}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
}
beforeEach(() => {
  vi.resetAllMocks();
  const generation = authStore.getState().beginTransition();
  authStore.getState().acceptSession(generation, login);
  vi.mocked(api.listManagement).mockResolvedValue({
    rows: [{ id, label: "Fixture record", status: "NEW", createdAt: date }],
    pagination,
  });
  vi.mocked(api.getInbox).mockResolvedValue(contact);
  vi.mocked(api.getNotes).mockResolvedValue({
    success: true,
    data: [],
    meta: { pagination: { ...pagination, total: 0, totalPages: 0 } },
  });
  vi.mocked(api.getEvents).mockResolvedValue({
    success: true,
    data: [],
    meta: { pagination: { ...pagination, total: 0, totalPages: 0 } },
  });
});
afterEach(() => {
  cleanup();
  authStore.getState().clearSession(authStore.getState().generation);
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});
describe("Contact & career management", () => {
  it("keeps management permissions ADMIN-only", () => {
    for (const group of [
      permissions.contactSubmissions,
      permissions.jobOpenings,
      permissions.jobApplications,
    ]) {
      expect(hasPermissions("ADMIN", Object.values(group))).toBe(true);
      expect(hasPermissions("EDITOR", Object.values(group))).toBe(false);
      expect(hasPermissions("AUTHOR", Object.values(group))).toBe(false);
    }
  });
  it("loads detail on demand and updates status with the current version", async () => {
    vi.mocked(api.changeInboxStatus).mockResolvedValue({
      success: true,
      data: { ...contact, status: "IN_PROGRESS", version: 1 },
    });
    mount("contact-submissions");
    expect(api.getInbox).not.toHaveBeenCalled();
    fireEvent.click(await screen.findByRole("button", { name: "Open" }));
    await screen.findByText("Private fixture message");
    fireEvent.change(screen.getByLabelText("Next status"), { target: { value: "IN_PROGRESS" } });
    fireEvent.click(screen.getByRole("button", { name: "Update status" }));
    await waitFor(() =>
      expect(api.changeInboxStatus).toHaveBeenCalledWith(
        "contact-submissions",
        id,
        0,
        "IN_PROGRESS",
      ),
    );
  });
  it("keeps quarantined CV download disabled", async () => {
    vi.mocked(api.getInbox).mockResolvedValue(application);
    mount("job-applications");
    fireEvent.click(await screen.findByRole("button", { name: "Open" }));
    const button = await screen.findByRole<HTMLButtonElement>("button", { name: "Download CV" });
    expect(button.disabled).toBe(true);
    expect(api.downloadCv).not.toHaveBeenCalled();
  });
  it("blocks another mutation after an unconfirmed note", async () => {
    vi.mocked(api.addNote).mockRejectedValue(new Error("private error"));
    mount("contact-submissions");
    fireEvent.click(await screen.findByRole("button", { name: "Open" }));
    fireEvent.change(await screen.findByLabelText("Add internal note"), {
      target: { value: "Follow up" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Add note" }));
    await screen.findByText(/Reload before another change/);
    expect(screen.getByRole<HTMLButtonElement>("button", { name: "Add note" }).disabled).toBe(true);
    expect(screen.queryByText("private error")).toBeNull();
  });
  it("locks published job content", async () => {
    vi.mocked(api.getJob).mockResolvedValue({
      id,
      title: "Published job",
      slug: "published-job",
      department: "Engineering",
      location: "Istanbul",
      summary: "Fixture",
      description: "Fixture description",
      employmentType: "FULL_TIME",
      workplaceType: "HYBRID",
      applicationDeadline: null,
      publishedAt: date,
      status: "PUBLISHED",
      version: 2,
      createdAt: date,
      updatedAt: date,
      translation: {
        locale: "tr",
        title: "İlan",
        slug: "ilan",
        department: "Yazılım",
        location: "İstanbul",
        summary: "Özet",
        description: "Açıklama",
      },
    });
    mount("job-openings");
    fireEvent.click(await screen.findByRole("button", { name: "Open" }));
    await screen.findByText("Published, closed and archived content is read-only.");
    expect(
      screen.getByRole<HTMLButtonElement>("button", { name: "Save English" }).closest("fieldset")
        ?.disabled,
    ).toBe(true);
    expect(
      screen.getByRole<HTMLButtonElement>("button", { name: "Save Turkish" }).closest("fieldset")
        ?.disabled,
    ).toBe(true);
    expect(screen.getByRole("button", { name: "CLOSED" })).toBeTruthy();
  });
  it("does not expose screens for non-ADMIN sessions", () => {
    authStore.getState().rotateSession(authStore.getState().generation, {
      ...login,
      user: { ...login.user, role: "EDITOR" },
    });
    mount("job-applications");
    expect(screen.queryByText("Job Applications")).toBeNull();
    expect(api.listManagement).not.toHaveBeenCalled();
  });
});
