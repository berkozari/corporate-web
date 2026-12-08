export const MAX_MEDIA_SELECTION = 20;
export function toggleMediaSelection(
  ids: readonly string[],
  id: string,
  multiple: boolean,
): string[] {
  if (ids.includes(id)) return ids.filter((value) => value !== id);
  if (!multiple) return [id];
  return ids.length >= MAX_MEDIA_SELECTION ? [...ids] : [...ids, id];
}
