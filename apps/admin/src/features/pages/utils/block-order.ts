import type { ReorderPageBlocksInput } from "@corporate-web/contracts";

export function planBlockMove(
  ids: readonly string[],
  sourceId: string,
  targetId: string,
): ReorderPageBlocksInput | null {
  if (ids.length > 100 || new Set(ids).size !== ids.length) return null;
  const from = ids.indexOf(sourceId);
  const to = ids.indexOf(targetId);
  if (from < 0 || to < 0 || from === to) return null;
  const blockIds = [...ids];
  blockIds.splice(from, 1);
  blockIds.splice(to, 0, sourceId);
  return { expectedBlockIds: [...ids], blockIds };
}

export function sameBlockOrder(a: readonly string[], b: readonly string[]): boolean {
  return a.length === b.length && a.every((id, index) => id === b[index]);
}
