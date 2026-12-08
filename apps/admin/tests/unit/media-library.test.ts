import { describe, expect, it, vi } from "vitest";
vi.mock("@/services/api/authenticated-api", () => ({ authenticatedRequest: vi.fn() }));
vi.mock("@/stores/auth.store", () => ({ authStore: { getState: vi.fn() } }));
import {
  validateFile,
  validateStorageUrl,
  shouldPoll,
  mediaKeys,
} from "@/features/media/services/media.api";

describe("media input and scope", () => {
  it.each([
    ["test.png", "image/png"],
    ["test.JPG", "image/jpeg"],
    ["test.webp", "image/webp"],
  ])("accepts %s", (name, type) => {
    expect(validateFile({ name, type, size: 1 }).mimeType).toBe(type);
  });
  it.each([
    ["test.svg", "image/svg+xml", 1],
    ["test.png", "image/jpeg", 1],
    ["../test.png", "image/png", 1],
    ["test.png", "image/png", 0],
    ["test.png", "image/png", 8 * 1024 * 1024 + 1],
  ] as const)("rejects %s (%s, %s)", (name, type, size) => {
    expect(() => validateFile({ name, type, size })).toThrow();
  });
  it.each([
    "javascript:alert(1)",
    "http://example.com/a",
    "https://user:pass@example.com/a",
    "https://example.com/a#fragment",
  ])("rejects unsafe URL %s", (url) => expect(() => validateStorageUrl(url)).toThrow());
  it("allows local storage and HTTPS", () => {
    expect(() => validateStorageUrl("http://127.0.0.1:9004/object")).not.toThrow();
    expect(() => validateStorageUrl("https://storage.example.com/object")).not.toThrow();
  });
  it("polls active processing only", () => {
    expect(shouldPoll(["READY", "UPLOADED"])).toBe(true);
    expect(shouldPoll(["PROCESSING"])).toBe(true);
    expect(shouldPoll(["READY", "FAILED", "PENDING_UPLOAD"])).toBe(false);
  });
  it("isolates cache keys by session", () => {
    expect(mediaKeys.preview("a", "id", "LARGE")).not.toEqual(
      mediaKeys.preview("b", "id", "LARGE"),
    );
  });
});
