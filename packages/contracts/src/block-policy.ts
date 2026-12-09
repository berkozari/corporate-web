/** Browser- and Node-compatible policy helpers; no database dependency. */
export const PAGE_BLOCK_DATA_LIMIT = 65_536;

export function isBlockText(value: string): boolean {
  // PostgreSQL JSONB cannot store NUL or unpaired UTF-16 surrogates.
  for (const character of value) {
    const point = character.codePointAt(0) ?? 0;
    if (point === 0 || (point >= 0xd800 && point <= 0xdfff)) return false;
  }
  return true;
}

export function isBlockLink(value: string): boolean {
  if (!value || value.length > 2048 || !isBlockText(value)) return false;
  if (
    Array.from(value).some(
      (c) => c.charCodeAt(0) <= 32 || c.charCodeAt(0) === 127 || c === "\\" || /\s/u.test(c),
    )
  )
    return false;
  // Internal links deliberately support canonical paths only (no query/fragment).
  if (value.startsWith("/")) return /^\/(?:[A-Za-z0-9_-]+\/)*[A-Za-z0-9_-]*$/.test(value);
  if (!value.startsWith("https://")) return false;
  try {
    const url = new URL(value);
    return (
      url.protocol === "https:" &&
      Boolean(url.hostname) &&
      !url.username &&
      !url.password &&
      /^https:\/\/[^/]/.test(value)
    );
  } catch {
    return false;
  }
}

/** Conservative upper bound for the PostgreSQL JSONB textual representation.
 * Apply to parsed registry data only: strings, booleans, null, small integers,
 * arrays and objects. Counts extra spaces even inside strings, intentionally.
 */
export function fitsPageBlockData(data: object): boolean {
  const serialized = JSON.stringify(data);
  let bytes = 0;
  for (const character of serialized) {
    const point = character.codePointAt(0) ?? 0;
    bytes += point <= 0x7f ? 1 : point <= 0x7ff ? 2 : point <= 0xffff ? 3 : 4;
    if (character === "," || character === ":") bytes += 1;
    if (bytes > PAGE_BLOCK_DATA_LIMIT) return false;
  }
  return true;
}
