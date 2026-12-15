import { describe, expect, it } from "vitest";
import {
  createTeamMemberSchema,
  teamMemberTranslationInputSchema,
} from "../../src/corporate-content.js";
import {
  updateTeamMemberSchema,
  teamMemberListQuerySchema,
  teamMemberMediaSchema,
  teamMemberTranslationParamsSchema,
} from "../../src/team-member-management.js";

describe("Team member management contracts", () => {
  it("preserves omitted PATCH fields", () =>
    expect(updateTeamMemberSchema.parse({ name: "New name" })).toEqual({ name: "New name" }));
  it("preserves false and zero", () =>
    expect(updateTeamMemberSchema.parse({ position: 0, isVisible: false })).toEqual({
      position: 0,
      isVisible: false,
    }));
  it("rejects empty and unknown PATCH fields", () => {
    expect(updateTeamMemberSchema.safeParse({}).success).toBe(false);
    expect(updateTeamMemberSchema.safeParse({ status: "PUBLISHED" }).success).toBe(false);
  });
  it("defaults list query", () =>
    expect(teamMemberListQuerySchema.parse({})).toEqual({
      page: 1,
      limit: 20,
      sortBy: "position",
      sortOrder: "asc",
    }));
  it("parses explicit false filters", () =>
    expect(
      teamMemberListQuerySchema.parse({
        page: "2",
        limit: "10",
        isVisible: "false",
        isFeatured: "true",
      }),
    ).toMatchObject({ page: 2, limit: 10, isVisible: false, isFeatured: true }));
  it("rejects invalid list queries", () => {
    for (const query of [
      { limit: "101" },
      { page: "0" },
      { page: "1e2" },
      { isVisible: "yes" },
      { sortBy: "bio" },
      { search: "\0" },
      { page: ["1", "2"] },
    ])
      expect(teamMemberListQuerySchema.safeParse(query).success).toBe(false);
  });
  it("accepts Turkish translation route only", () => {
    const id = "b0e96bde-a6c6-4a84-9744-62bb16419669";
    expect(teamMemberTranslationParamsSchema.safeParse({ id, locale: "tr" }).success).toBe(true);
    expect(teamMemberTranslationParamsSchema.safeParse({ id, locale: "en" }).success).toBe(false);
  });
  it("accepts a UUID v4 or null photo", () => {
    expect(
      teamMemberMediaSchema.safeParse({ photoMediaId: "b0e96bde-a6c6-4a84-9744-62bb16419669" })
        .success,
    ).toBe(true);
    expect(teamMemberMediaSchema.safeParse({ photoMediaId: null }).success).toBe(true);
    expect(teamMemberMediaSchema.safeParse({}).success).toBe(false);
  });
  it("requires name and role on create", () => {
    expect(createTeamMemberSchema.safeParse({ name: "Ada" }).success).toBe(false);
    expect(createTeamMemberSchema.safeParse({ name: "Ada", role: "Developer" }).success).toBe(true);
  });
  it("does not allow translation to override the shared name", () => {
    expect(
      teamMemberTranslationInputSchema.safeParse({ locale: "tr", role: "Geliştirici" }).success,
    ).toBe(true);
    expect(
      teamMemberTranslationInputSchema.safeParse({
        locale: "tr",
        role: "Geliştirici",
        name: "Other",
      }).success,
    ).toBe(false);
  });
});
