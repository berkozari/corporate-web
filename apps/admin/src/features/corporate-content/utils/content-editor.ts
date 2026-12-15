import { z } from "zod";
import { ApiError } from "@/services/api/api-error";
import { authStore } from "@/stores/auth.store";
import {
  contentConfig,
  type ContentDetail,
  type ContentKind,
  type TextValues,
  type TextField,
} from "../services/content.api";

export type EditorValues = {
  text: TextValues;
  position: string;
  isVisible: boolean;
  isFeatured: boolean;
  relationId: string | null;
};
export const fieldLabels: Record<TextField, string> = {
  title: "Title",
  slug: "Slug",
  summary: "Summary",
  body: "Body",
  problem: "Problem",
  solution: "Solution",
  outcome: "Outcome",
  name: "Name",
  role: "Role",
  bio: "Biography",
  question: "Question",
  answer: "Answer",
  authorName: "Author name",
  authorRole: "Author role",
  quote: "Quote",
  description: "Description",
};
export function fieldsFor(kind: ContentKind, locale: "EN" | "TR") {
  const config = contentConfig[kind];
  return locale === "TR" ? (config.translationFields ?? config.fields) : config.fields;
}
export function textValues(
  kind: ContentKind,
  source?: TextValues | null,
  locale: "EN" | "TR" = "EN",
): TextValues {
  return Object.fromEntries(fieldsFor(kind, locale).map((key) => [key, source?.[key] ?? ""]));
}
export function editorValues(kind: ContentKind, source?: ContentDetail): EditorValues {
  const relation = contentConfig[kind].relation;
  return {
    text: textValues(kind, source),
    position: String(source?.position ?? 0),
    isVisible: source?.isVisible ?? false,
    isFeatured: source?.isFeatured ?? false,
    relationId: relation && source ? (source[relation.field] ?? null) : null,
  };
}
export function basePayload(kind: ContentKind, values: EditorValues, updating: boolean) {
  const relation = contentConfig[kind].relation;
  const data: Record<string, unknown> = {
    ...textValues(kind, values.text),
    position: /^\d+$/.test(values.position) ? Number(values.position) : NaN,
    isVisible: values.isVisible,
    isFeatured: values.isFeatured,
  };
  if (relation && !(updating && relation.immutable)) data[relation.field] = values.relationId;
  return data;
}
export function patchPayload(kind: ContentKind, current: EditorValues, saved: EditorValues) {
  const next = basePayload(kind, current, true);
  const previous = basePayload(kind, saved, true);
  return Object.fromEntries(
    Object.entries(next).filter(([key, value]) => !Object.is(value, previous[key])),
  );
}
export function translationPayload(kind: ContentKind, values: TextValues) {
  return { ...textValues(kind, values, "TR"), locale: "tr" };
}
export function sameValues(a: unknown, b: unknown) {
  return JSON.stringify(a) === JSON.stringify(b);
}
export function activeScope(scope: string) {
  const state = authStore.getState();
  return (
    state.status === "authenticated" &&
    state.session?.scopeId === scope &&
    state.session.user.role === "ADMIN"
  );
}
export function operationError(error: unknown): string {
  if (error instanceof z.ZodError)
    return error.issues
      .map((issue) => `${issue.path.join(".") || "Input"}: ${issue.message}`)
      .join("; ");
  if (error instanceof ApiError) {
    if (error.status === 409)
      return "Conflict: the slug, relation or referenced resource is unavailable. Review the saved content.";
    if (error.status === 404) return "The requested record is no longer available.";
    if (error.status === 400 || error.status === 422) return "Please check the submitted fields.";
    if (error.status === 403 || error.status === 401)
      return "Your session or permissions do not allow this action.";
    if (error.status === 429) return "Too many requests. Try again later.";
  }
  return "The operation could not be confirmed. Return to the list and reopen the saved record before retrying.";
}
export function uncertainOutcome(error: unknown): boolean {
  return !(
    error instanceof z.ZodError ||
    (error instanceof ApiError &&
      error.kind === "http" &&
      error.status !== null &&
      [400, 401, 403, 404, 409, 422, 429].includes(error.status))
  );
}
