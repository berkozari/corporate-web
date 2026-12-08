import type { Request } from "express";

// A missing header is undefined; duplicates are deliberately invalid (empty).
export function readUniqueHeader(
  request: Pick<Request, "rawHeaders">,
  name: string,
): string | undefined {
  const target = name.toLowerCase();
  let value: string | undefined;
  for (let i = 0; i < request.rawHeaders.length; i += 2) {
    if (request.rawHeaders[i]?.toLowerCase() !== target) continue;
    if (value !== undefined) return "";
    value = request.rawHeaders[i + 1] ?? "";
  }
  return value;
}

export function readUniqueCookie(
  request: Pick<Request, "rawHeaders" | "cookies">,
  name: string,
): string | null {
  let matches = 0;
  for (let i = 0; i < request.rawHeaders.length; i += 2) {
    if (request.rawHeaders[i]?.toLowerCase() !== "cookie") continue;
    for (const part of (request.rawHeaders[i + 1] ?? "").split(";")) {
      const separator = part.indexOf("=");
      if (separator >= 0 && part.slice(0, separator).trim() === name) matches++;
    }
  }
  if (matches !== 1) return null;
  const cookies: unknown = request.cookies;
  if (typeof cookies !== "object" || cookies === null || !Object.hasOwn(cookies, name)) return null;
  const value = (cookies as Record<string, unknown>)[name];
  return typeof value === "string" ? value : null;
}
