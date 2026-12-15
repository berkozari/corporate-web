// Read only visible text from validated documents. Never emit markup or raw attributes.
const visibleKeys = new Set([
  "title",
  "description",
  "label",
  "value",
  "text",
  "question",
  "answer",
  "caption",
  "altText",
  "sections",
  "items",
  "images",
  "button",
  "content",
  "data",
]);
export function collectSearchText(input: unknown): string[] {
  if (typeof input === "string") return [input];
  if (Array.isArray(input)) return input.flatMap(collectSearchText);
  if (input === null || typeof input !== "object") return [];
  return Object.entries(input).flatMap(([key, value]) =>
    visibleKeys.has(key) ? collectSearchText(value) : [],
  );
}
export function searchSnippet(
  parts: readonly string[],
  query: string,
  locale: "en" | "tr",
): string {
  const normalize = (value: string) => value.toLocaleLowerCase(locale);
  const terms = normalize(query).match(/[\p{L}\p{N}]+/gu) ?? [];
  const text = parts.map((part) => part.replace(/\s+/gu, " ").trim()).filter(Boolean);
  const chosen =
    text.find((part) => terms.some((term) => normalize(part).includes(term))) ?? text[0] ?? "";
  const normalized = normalize(chosen);
  const hits = terms.map((term) => normalized.indexOf(term)).filter((index) => index >= 0);
  const offset = hits.length ? Math.max(0, Math.min(...hits) - 60) : 0;
  const chars = Array.from(chosen);
  const start = Math.min(
    Array.from(chosen.slice(0, offset)).length,
    Math.max(0, chars.length - 240),
  );
  const end = Math.min(start + 240, chars.length);
  return `${start > 0 ? "…" : ""}${chars.slice(start, end).join("")}${end < chars.length ? "…" : ""}`;
}
