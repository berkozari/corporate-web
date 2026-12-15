import { describe, expect, it } from "vitest";
import {
  basePayload,
  editorValues,
  patchPayload,
  textValues,
  translationPayload,
  uncertainOutcome,
} from "@/features/corporate-content/utils/content-editor";
import { contentConfig, contentKeys } from "@/features/corporate-content/services/content.api";
import { ApiError } from "@/services/api/api-error";
const id = "550e8400-e29b-41d4-a716-446655440000";
const detail = {
  id,
  title: "Service",
  slug: "service",
  summary: "Summary",
  body: "Body",
  position: 5,
  isVisible: true,
  isFeatured: true,
  updatedAt: "2026-12-15T00:00:00.000Z",
};
describe("Corporate content form policy", () => {
  it("uses safe editorial defaults and validates new content", () => {
    const values = editorValues("services");
    expect(values).toMatchObject({ position: "0", isVisible: false, isFeatured: false });
    expect(
      contentConfig.services.create.safeParse(basePayload("services", values, false)).success,
    ).toBe(false);
  });
  it("sends only changed fields, including false and zero", () => {
    const saved = editorValues("services", detail);
    const current = { ...saved, position: "0", isFeatured: false };
    expect(patchPayload("services", current, saved)).toEqual({ position: 0, isFeatured: false });
  });
  it("does not convert blank position to zero", () => {
    const values = { ...editorValues("services", detail), position: "" };
    expect(
      contentConfig.services.update.safeParse(
        patchPayload("services", values, editorValues("services", detail)),
      ).success,
    ).toBe(false);
  });
  it("supports nullable client detachment", () => {
    const saved = editorValues("projects", { ...detail, clientId: id });
    expect(patchPayload("projects", { ...saved, relationId: null }, saved)).toEqual({
      clientId: null,
    });
  });
  it("requires a project at creation but omits it from case study PATCH", () => {
    const saved = editorValues("case-studies", { ...detail, projectId: id });
    expect(basePayload("case-studies", saved, false)).toMatchObject({ projectId: id });
    expect(basePayload("case-studies", saved, true)).not.toHaveProperty("projectId");
    expect(
      contentConfig["case-studies"].create.safeParse(
        basePayload("case-studies", { ...saved, relationId: null }, false),
      ).success,
    ).toBe(false);
  });
  it("sends only localized content fields with locale tr", () => {
    const values = textValues("case-studies", {
      title: "Case",
      slug: "case",
      problem: "P",
      solution: "S",
      outcome: "O",
      body: "ignored",
    });
    expect(translationPayload("case-studies", values)).toEqual({
      title: "Case",
      slug: "case",
      problem: "P",
      solution: "S",
      outcome: "O",
      locale: "tr",
    });
  });
  it("isolates caches by session and module", () => {
    expect(contentKeys.editor("a", "services", id)).not.toEqual(
      contentKeys.editor("b", "services", id),
    );
    expect(contentKeys.editor("a", "services", id)).not.toEqual(
      contentKeys.editor("a", "projects", id),
    );
  });
  it("distinguishes a rejected mutation from an unconfirmed outcome", () => {
    expect(
      uncertainOutcome(
        new ApiError({ kind: "http", status: 409, code: "CONFLICT", message: "Conflict" }),
      ),
    ).toBe(false);
    expect(
      uncertainOutcome(new ApiError({ kind: "timeout", code: "TIMEOUT", message: "Timeout" })),
    ).toBe(true);
  });
});
