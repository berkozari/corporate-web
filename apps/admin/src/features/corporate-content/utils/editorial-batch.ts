import {
  corporateEditorialBatchSchema,
  equalEditorialState,
  type CorporateEditorialState,
} from "@corporate-web/contracts";
import type { ContentSummary } from "../services/content.api";
export type EditorialDraft = {
  id: string;
  position: string;
  isVisible: boolean;
  isFeatured: boolean;
};
export function editorialState(row: ContentSummary): CorporateEditorialState {
  return { position: row.position, isVisible: row.isVisible, isFeatured: row.isFeatured };
}
export function makeEditorialDrafts(rows: ContentSummary[]): EditorialDraft[] {
  return rows.map((row) => ({
    id: row.id,
    ...editorialState(row),
    position: String(row.position),
  }));
}
export function editorialChanges(rows: ContentSummary[], drafts: EditorialDraft[]) {
  const original = new Map(rows.map((row) => [row.id, editorialState(row)]));
  return drafts.flatMap((draft) => {
    const expected = original.get(draft.id);
    if (!expected) throw new Error("Unknown editorial record");
    const next = {
      position: /^\d+$/.test(draft.position) ? Number(draft.position) : NaN,
      isVisible: draft.isVisible,
      isFeatured: draft.isFeatured,
    };
    return equalEditorialState(expected, next) ? [] : [{ id: draft.id, expected, next }];
  });
}
export function makeEditorialBatch(rows: ContentSummary[], drafts: EditorialDraft[]) {
  return corporateEditorialBatchSchema.parse({ items: editorialChanges(rows, drafts) });
}
