import { describe, expect, it } from "vitest";
import {
  contactManagementListQuerySchema,
  contactManagementPageQuerySchema,
  contactStatusCommandSchema,
  createContactNoteSchema,
  contactManagementSummarySchema,
} from "@corporate-web/contracts";
import { assertContactTransition } from "../../src/modules/contact/contact-status-policy.js";
import { hasPermission } from "../../src/constants/permissions.js";

describe("Contact management", () => {
  it("defaults and bounds pagination", () => {
    expect(contactManagementListQuerySchema.parse({})).toEqual({ page: 1, limit: 20 });
    expect(
      contactManagementListQuerySchema.parse({
        page: "2",
        limit: "50",
        status: "NEW",
        locale: "tr",
      }),
    ).toEqual({ page: 2, limit: 50, status: "NEW", locale: "tr" });
    for (const query of [
      { page: "0" },
      { page: "1001" },
      { limit: "51" },
      { page: ["1", "2"] },
      { page: "1e2" },
      { page: " 1" },
    ])
      expect(contactManagementPageQuerySchema.safeParse(query).success).toBe(false);
  });
  it("rejects unknown filters and invalid status or locale", () => {
    for (const query of [
      { email: "private@example.invalid" },
      { status: "DRAFT" },
      { locale: "de" },
    ])
      expect(contactManagementListQuerySchema.safeParse(query).success).toBe(false);
  });
  it("rejects mass assignment and invalid expected versions", () => {
    expect(
      contactStatusCommandSchema.safeParse({ status: "RESOLVED", expectedVersion: 1 }).success,
    ).toBe(true);
    for (const input of [
      { status: "NEW", expectedVersion: -1 },
      { status: "NEW", expectedVersion: 2147483647 },
      { status: "NEW", expectedVersion: "0" },
      { status: "NEW", expectedVersion: 0, actorId: "fake" },
    ])
      expect(contactStatusCommandSchema.safeParse(input).success).toBe(false);
  });
  it("accepts valid lifecycle transitions", () => {
    expect(() => assertContactTransition("NEW", "IN_PROGRESS")).not.toThrow();
    expect(() => assertContactTransition("IN_PROGRESS", "RESOLVED")).not.toThrow();
    expect(() => assertContactTransition("RESOLVED", "ARCHIVED")).not.toThrow();
    expect(() => assertContactTransition("ARCHIVED", "IN_PROGRESS")).not.toThrow();
    expect(() => assertContactTransition("SPAM", "NEW")).not.toThrow();
  });
  it("rejects invalid and no-op transitions", () => {
    for (const [from, to] of [
      ["NEW", "RESOLVED"],
      ["NEW", "NEW"],
      ["ARCHIVED", "SPAM"],
      ["IN_PROGRESS", "NEW"],
    ] as const)
      expect(() => assertContactTransition(from, to)).toThrow(
        "Contact status transition is not allowed",
      );
  });
  it("validates notes without permitting client-supplied identity", () => {
    expect(createContactNoteSchema.safeParse({ body: "First line\nSecond line" }).success).toBe(
      true,
    );
    for (const input of [
      { body: " " },
      { body: "a".repeat(2001) },
      { body: "a\u0000b" },
      { body: "Note", authorId: "fake" },
    ])
      expect(createContactNoteSchema.safeParse(input).success).toBe(false);
  });
  it("keeps contact management ADMIN-only", () => {
    for (const permission of [
      "contact-submissions:read",
      "contact-submissions:update-status",
      "contact-submissions:add-note",
    ]) {
      expect(hasPermission("ADMIN", permission)).toBe(true);
      expect(hasPermission("EDITOR", permission)).toBe(false);
      expect(hasPermission("AUTHOR", permission)).toBe(false);
    }
    expect(hasPermission("ADMIN", "contact-submissions:delete")).toBe(false);
  });
  it("prevents private detail fields in list summaries", () => {
    const item = {
      id: "12345678-1234-4234-8234-123456789abc",
      fullName: "Fixture",
      subject: "Subject",
      status: "NEW",
      locale: "tr",
      version: 0,
      createdAt: "2026-12-16T09:00:00.000Z",
      updatedAt: "2026-12-16T09:00:00.000Z",
    };
    expect(contactManagementSummarySchema.safeParse(item).success).toBe(true);
    expect(
      contactManagementSummarySchema.safeParse({ ...item, email: "fixture@example.invalid" })
        .success,
    ).toBe(false);
    expect(contactManagementSummarySchema.safeParse({ ...item, message: "Private" }).success).toBe(
      false,
    );
  });
});
