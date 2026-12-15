import { createHash } from "node:crypto";
import {
  blogPublicationSnapshotSchema,
  type BlogPublicationSnapshot,
} from "@corporate-web/contracts";

// JSONB does not preserve object key order. Arrays (including document nodes) retain order.
export function hashBlogSource(source: unknown): string {
  const json = JSON.stringify(source, (_key, value: unknown) => {
    if (value !== null && typeof value === "object" && !Array.isArray(value)) {
      return Object.fromEntries(
        Object.entries(value).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)),
      );
    }
    return value;
  });
  return createHash("sha256").update(json).digest("hex");
}
function containsText(input: unknown): boolean {
  if (input === null || typeof input !== "object") return false;
  const value = input as Record<string, unknown>;
  return (
    (value.type === "text" && typeof value.text === "string" && value.text.trim().length > 0) ||
    (Array.isArray(value.content) && value.content.some(containsText))
  );
}
export function checkBlogSnapshot(source: unknown): {
  snapshot: BlogPublicationSnapshot | null;
  blockers: string[];
} {
  const parsed = blogPublicationSnapshotSchema.safeParse(source);
  if (!parsed.success)
    return {
      snapshot: null,
      blockers: [
        "Both locales, valid documents, an active author and all assigned category/tag translations are required.",
      ],
    };
  if (!containsText(parsed.data.en.body) || !containsText(parsed.data.tr.body))
    return {
      snapshot: null,
      blockers: ["Both English and Turkish documents must contain non-blank text."],
    };
  if (Buffer.byteLength(JSON.stringify(parsed.data), "utf8") > 850_000)
    return { snapshot: null, blockers: ["The combined publication snapshot is too large."] };
  return { snapshot: parsed.data, blockers: [] };
}
export const blogRevisionMediaKey = (postId: string, revisionId: string) =>
  `blog:post:${postId}:revision:${revisionId}`;
