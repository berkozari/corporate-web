// A small, closed subset of the Tiptap/ProseMirror JSON grammar. No HTML execution.
export const BLOG_DOCUMENT_MAX_BYTES = 200_000;
export const BLOG_DOCUMENT_MAX_DEPTH = 12;
export const BLOG_DOCUMENT_MAX_NODES = 2_000;
export const BLOG_DOCUMENT_MAX_CHILDREN = 500;

export type BlogMark = {
  type: "bold" | "italic" | "strike" | "underline" | "code" | "link";
  attrs?: { href: string; target?: null; rel?: null; class?: null; title?: null };
};
export type BlogNode = {
  type:
    | "paragraph"
    | "heading"
    | "blockquote"
    | "bulletList"
    | "orderedList"
    | "listItem"
    | "codeBlock"
    | "horizontalRule"
    | "hardBreak"
    | "text";
  attrs?: { level?: 2 | 3; start?: number; type?: null; language?: string | null };
  content?: BlogNode[];
  text?: string;
  marks?: BlogMark[];
};
export type BlogDocument = { type: "doc"; content: BlogNode[] };

export function isSafeBlogLink(value: unknown): value is string {
  if (
    typeof value !== "string" ||
    value.length === 0 ||
    value.length > 2048 ||
    /[\s\\\u200b-\u200f\u202a-\u202e\u2060-\u206f]/u.test(value) ||
    [...value].some(
      (char) => char.charCodeAt(0) < 32 || (char.charCodeAt(0) >= 127 && char.charCodeAt(0) <= 159),
    ) ||
    /%(?:0[0-9a-f]|1[0-9a-f]|7f|5c)/i.test(value)
  )
    return false;
  if (value.startsWith("/") && !value.startsWith("//")) return !/^\/%2f/i.test(value);
  if (!value.startsWith("https://") || value.startsWith("https:///")) return false;
  try {
    const url = new URL(value);
    return url.protocol === "https:" && Boolean(url.hostname) && !url.username && !url.password;
  } catch {
    return false;
  }
}

function record(value: unknown): value is Record<string, unknown> {
  return (
    typeof value === "object" &&
    value !== null &&
    !Array.isArray(value) &&
    (Object.getPrototypeOf(value) === Object.prototype || Object.getPrototypeOf(value) === null)
  );
}
function keys(value: Record<string, unknown>, allowed: readonly string[]): boolean {
  return Object.keys(value).every((key) => allowed.includes(key));
}
const blockTypes = [
  "paragraph",
  "heading",
  "blockquote",
  "bulletList",
  "orderedList",
  "codeBlock",
  "horizontalRule",
];
const inlineTypes = ["text", "hardBreak"];
const markTypes = ["bold", "italic", "strike", "underline", "code", "link"];

function validMarks(value: unknown): boolean {
  if (!Array.isArray(value) || value.length > markTypes.length) return false;
  const seen = new Set<string>();
  for (const mark of value) {
    if (
      !record(mark) ||
      !keys(mark, ["type", "attrs"]) ||
      typeof mark.type !== "string" ||
      !markTypes.includes(mark.type) ||
      seen.has(mark.type)
    )
      return false;
    seen.add(mark.type);
    if (mark.type === "link") {
      if (
        !record(mark.attrs) ||
        !keys(mark.attrs, ["href", "target", "rel", "class", "title"]) ||
        !isSafeBlogLink(mark.attrs.href)
      )
        return false;
      for (const key of ["target", "rel", "class", "title"]) {
        if (Object.hasOwn(mark.attrs, key) && mark.attrs[key] !== null) return false;
      }
    } else if (Object.hasOwn(mark, "attrs")) return false;
  }
  // ProseMirror's code mark excludes other marks.
  return !seen.has("code") || seen.size === 1;
}

export function isBlogDocument(value: unknown): value is BlogDocument {
  if (
    !record(value) ||
    !keys(value, ["type", "content"]) ||
    value.type !== "doc" ||
    !Array.isArray(value.content) ||
    value.content.length > BLOG_DOCUMENT_MAX_CHILDREN
  )
    return false;
  let count = 0;
  let textUnits = 0;
  function node(input: unknown, allowed: readonly string[], depth: number): boolean {
    if (
      ++count > BLOG_DOCUMENT_MAX_NODES ||
      depth > BLOG_DOCUMENT_MAX_DEPTH ||
      !record(input) ||
      typeof input.type !== "string" ||
      !allowed.includes(input.type)
    )
      return false;
    const type = input.type;
    if (type === "text") {
      if (
        !keys(input, ["type", "text", "marks"]) ||
        typeof input.text !== "string" ||
        input.text.length === 0 ||
        input.text.includes("\0")
      )
        return false;
      textUnits += input.text.length;
      return (
        textUnits <= BLOG_DOCUMENT_MAX_BYTES &&
        (!Object.hasOwn(input, "marks") || validMarks(input.marks))
      );
    }
    if (type === "hardBreak")
      return (
        keys(input, ["type", "marks"]) &&
        (!Object.hasOwn(input, "marks") || validMarks(input.marks))
      );
    if (type === "horizontalRule") return keys(input, ["type"]);
    if (!keys(input, ["type", "attrs", "content"])) return false;
    const attrs = input.attrs;
    if (type === "heading") {
      if (!record(attrs) || !keys(attrs, ["level"]) || (attrs.level !== 2 && attrs.level !== 3))
        return false;
    } else if (type === "orderedList") {
      if (
        Object.hasOwn(input, "attrs") &&
        (!record(attrs) ||
          !keys(attrs, ["start", "type"]) ||
          typeof attrs.start !== "number" ||
          !Number.isInteger(attrs.start) ||
          attrs.start < 1 ||
          attrs.start > 10000 ||
          (Object.hasOwn(attrs, "type") && attrs.type !== null))
      )
        return false;
    } else if (type === "codeBlock") {
      if (
        Object.hasOwn(input, "attrs") &&
        (!record(attrs) ||
          !keys(attrs, ["language"]) ||
          !(
            attrs.language === null ||
            (typeof attrs.language === "string" && /^[a-zA-Z0-9_+-]{1,40}$/.test(attrs.language))
          ))
      )
        return false;
    } else if (Object.hasOwn(input, "attrs")) return false;
    const children = Object.hasOwn(input, "content") ? input.content : [];
    if (!Array.isArray(children) || children.length > BLOG_DOCUMENT_MAX_CHILDREN) return false;
    if (type === "paragraph" || type === "heading")
      return children.every((child) => node(child, inlineTypes, depth + 1));
    if (type === "codeBlock")
      return children.every(
        (child) =>
          record(child) && !Object.hasOwn(child, "marks") && node(child, ["text"], depth + 1),
      );
    if (type === "bulletList" || type === "orderedList")
      return children.length > 0 && children.every((child) => node(child, ["listItem"], depth + 1));
    if (type === "listItem")
      return (
        children.length > 0 &&
        record(children[0]) &&
        children[0].type === "paragraph" &&
        children.every((child) => node(child, blockTypes, depth + 1))
      );
    return (
      type === "blockquote" &&
      children.length > 0 &&
      children.every((child) => node(child, blockTypes, depth + 1))
    );
  }
  if (!value.content.every((child) => node(child, blockTypes, 1))) return false;
  // Serialize only after depth/shape/count checks; cyclic node graphs fail the depth bound.
  try {
    return new TextEncoder().encode(JSON.stringify(value)).length <= BLOG_DOCUMENT_MAX_BYTES;
  } catch {
    return false;
  }
}
