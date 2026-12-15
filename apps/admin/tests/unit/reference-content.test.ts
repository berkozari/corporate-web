import { beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("@/services/api/authenticated-api", () => ({ authenticatedRequest: vi.fn() }));
import { authenticatedRequest } from "@/services/api/authenticated-api";
import {
  contentConfig,
  contentKeys,
  getEditor,
  listContent,
  recordLabel,
  saveCover,
  saveTranslation,
  type ContentDetail,
  type ContentKind,
} from "@/features/corporate-content/services/content.api";
import {
  basePayload,
  editorValues,
  patchPayload,
  textValues,
  translationPayload,
} from "@/features/corporate-content/utils/content-editor";
const id = "550e8400-e29b-41d4-a716-446655440000";
const signal = new AbortController().signal;
const detail = {
  id,
  name: "Example",
  role: "Engineer",
  bio: "Bio",
  authorName: "Example",
  authorRole: "Director",
  quote: "Quote",
  question: "Question?",
  answer: "Answer",
  description: "Description",
  position: 2,
  isVisible: true,
  isFeatured: true,
  updatedAt: "2026-12-15T00:00:00.000Z",
} satisfies ContentDetail;
beforeEach(() => {
  vi.resetAllMocks();
});
describe("Reference content configuration and adapter", () => {
  it.each(["faqs", "testimonials"] as const)(
    "does not request a media endpoint for %s",
    async (kind) => {
      vi.mocked(authenticatedRequest)
        .mockResolvedValueOnce({ data: detail })
        .mockResolvedValueOnce({ data: [] });
      expect(await getEditor(kind, id, signal)).toEqual({
        detail,
        translation: null,
        coverMediaId: null,
      });
      expect(authenticatedRequest).toHaveBeenCalledTimes(2);
      expect(() => saveCover(kind, id, null)).toThrow(/does not support media/);
      expect(authenticatedRequest).toHaveBeenCalledTimes(2);
    },
  );
  it.each([
    ["team-members", "photoMediaId"],
    ["clients", "logoMediaId"],
    ["services", "coverMediaId"],
  ] as const)("maps media requests and response for %s", (kind, field) => {
    void saveCover(kind, id, id);
    const call = vi.mocked(authenticatedRequest).mock.calls[0];
    expect(call?.[0]).toBe(`/admin/${kind}/${id}/media`);
    expect(call?.[2]).toEqual({ method: "PATCH", data: { [field]: id } });
    expect(call?.[1].parse({ success: true, data: { [field]: id } })).toEqual({
      success: true,
      data: { coverMediaId: id },
    });
    void saveCover(kind, id, null);
    expect(authenticatedRequest).toHaveBeenLastCalledWith(
      `/admin/${kind}/${id}/media`,
      expect.anything(),
      { method: "PATCH", data: { [field]: null } },
    );
  });
  it("only sends localized team fields", () => {
    expect(translationPayload("team-members", detail)).toEqual({
      locale: "tr",
      role: "Engineer",
      bio: "Bio",
    });
    expect(textValues("team-members", detail, "TR")).not.toHaveProperty("name");
  });
  it("only sends localized testimonial fields", () => {
    expect(translationPayload("testimonials", detail)).toEqual({
      locale: "tr",
      authorRole: "Director",
      quote: "Quote",
    });
    expect(textValues("testimonials", detail, "TR")).not.toHaveProperty("authorName");
  });
  it("sends client name and description as localized fields", () => {
    void saveTranslation("clients", id, translationPayload("clients", detail));
    expect(authenticatedRequest).toHaveBeenCalledWith(
      `/admin/clients/${id}/translations/tr`,
      expect.anything(),
      { method: "PUT", data: { locale: "tr", name: "Example", description: "Description" } },
    );
  });
  it("sends FAQ question and answer, rejects blank answer", () => {
    expect(translationPayload("faqs", detail)).toEqual({
      locale: "tr",
      question: "Question?",
      answer: "Answer",
    });
    const values = editorValues("faqs", detail);
    expect(
      contentConfig.faqs.create.safeParse(
        basePayload("faqs", { ...values, text: { question: "Question?", answer: " " } }, false),
      ).success,
    ).toBe(false);
  });
  it("keeps client detachment and false/zero changes in testimonial PATCH", () => {
    const saved = editorValues("testimonials", { ...detail, clientId: id });
    expect(
      patchPayload(
        "testimonials",
        { ...saved, relationId: null, position: "0", isFeatured: false },
        saved,
      ),
    ).toEqual({ clientId: null, position: 0, isFeatured: false });
  });
  it.each(["team-members", "faqs", "testimonials", "clients"] as const)(
    "validates all configured sort fields for %s",
    (kind) => {
      for (const sortBy of contentConfig[kind].sortFields)
        expect(contentConfig[kind].query.safeParse({ sortBy }).success).toBe(true);
      expect(contentConfig[kind].query.safeParse({ sortBy: "slug" }).success).toBe(false);
      void listContent(kind, { sortBy: contentConfig[kind].primaryField }, signal);
      expect(authenticatedRequest).toHaveBeenCalledWith(
        `/admin/${kind}`,
        expect.anything(),
        expect.objectContaining({ signal }),
      );
    },
  );
  it("uses module-specific labels and scope-isolated query keys", () => {
    const kinds: ContentKind[] = ["team-members", "faqs", "testimonials", "clients"];
    expect(kinds.map((kind) => recordLabel(kind, detail))).toEqual([
      "Example",
      "Question?",
      "Example",
      "Example",
    ]);
    expect(contentKeys.editor("one", "clients", id)).not.toEqual(
      contentKeys.editor("two", "clients", id),
    );
  });
});
