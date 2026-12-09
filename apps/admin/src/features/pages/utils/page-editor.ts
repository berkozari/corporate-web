import {
  createPageSchema,
  updatePageSchema,
  updatePageSeoSchema,
  updatePageMediaSchema,
  type PageDetailData,
  type PageMediaData,
  type CreatePageInput,
  type UpdatePageInput,
  type UpdatePageSeoInput,
  type UpdatePageMediaInput,
} from "@corporate-web/contracts";
export type EditorValues = {
  title: string;
  slug: string;
  body: string;
  seoTitle: string;
  seoDescription: string;
};
export type SavedPage = { page: PageDetailData; media: PageMediaData };
export const emptyValues: EditorValues = {
  title: "",
  slug: "",
  body: "",
  seoTitle: "",
  seoDescription: "",
};
export const emptyMedia: PageMediaData = { coverMediaId: null, ogMediaId: null };
export function editorValues(saved: SavedPage | null): EditorValues {
  if (!saved) return { ...emptyValues };
  const { title, slug, body, seoTitle, seoDescription } = saved.page;
  return { title, slug, body, seoTitle: seoTitle ?? "", seoDescription: seoDescription ?? "" };
}
export function isEditorDirty(saved: SavedPage | null, values: EditorValues, media: PageMediaData) {
  const base = editorValues(saved);
  const images = saved?.media ?? emptyMedia;
  return (
    Object.keys(base).some(
      (key) => base[key as keyof EditorValues] !== values[key as keyof EditorValues],
    ) ||
    images.coverMediaId !== media.coverMediaId ||
    images.ogMediaId !== media.ogMediaId
  );
}
export function planEditorSave(
  saved: SavedPage | null,
  values: EditorValues,
  media: PageMediaData,
) {
  if (saved?.page.status === "PUBLISHED") throw new Error("Unpublish before editing.");
  const base = editorValues(saved);
  const core = { title: values.title.trim(), slug: values.slug, body: values.body };
  const seo = {
    seoTitle: values.seoTitle.trim() || null,
    seoDescription: values.seoDescription.trim() || null,
  };
  const currentMedia = saved?.media ?? emptyMedia;
  const patch: UpdatePageInput = {};
  const seoPatch: UpdatePageSeoInput = {};
  const mediaPatch: UpdatePageMediaInput = {};
  if (saved) {
    if (core.title !== base.title) patch.title = core.title;
    if (core.slug !== base.slug) patch.slug = core.slug;
    if (core.body !== base.body) patch.body = core.body;
  }
  if (seo.seoTitle !== (saved?.page.seoTitle ?? null)) seoPatch.seoTitle = seo.seoTitle;
  if (seo.seoDescription !== (saved?.page.seoDescription ?? null))
    seoPatch.seoDescription = seo.seoDescription;
  if (media.coverMediaId !== currentMedia.coverMediaId)
    mediaPatch.coverMediaId = media.coverMediaId;
  if (media.ogMediaId !== currentMedia.ogMediaId) mediaPatch.ogMediaId = media.ogMediaId;
  return {
    create: saved ? null : createPageSchema.parse(core),
    update: Object.keys(patch).length ? updatePageSchema.parse(patch) : null,
    seo: Object.keys(seoPatch).length ? updatePageSeoSchema.parse(seoPatch) : null,
    media: Object.keys(mediaPatch).length ? updatePageMediaSchema.parse(mediaPatch) : null,
  };
}
export type SaveStage = "create" | "content" | "seo" | "media";
type Operations = {
  create: (data: CreatePageInput) => Promise<{ data: PageDetailData }>;
  update: (id: string, data: UpdatePageInput) => Promise<{ data: PageDetailData }>;
  seo: (id: string, data: UpdatePageSeoInput) => Promise<{ data: PageDetailData }>;
  media: (id: string, data: UpdatePageMediaInput) => Promise<{ data: PageMediaData }>;
};
// Report each acknowledged step immediately. A later failure never discards a created ID.
export async function saveEditor(
  saved: SavedPage | null,
  plan: ReturnType<typeof planEditorSave>,
  operations: Operations,
  active: () => boolean,
  onStage: (stage: SaveStage) => void,
  onSaved: (saved: SavedPage) => void,
): Promise<SavedPage> {
  let result = saved;
  const ensureActive = () => {
    if (!active()) throw new Error("Session changed");
  };
  function acknowledge(next: SavedPage) {
    ensureActive();
    onSaved(next);
  }
  ensureActive();
  if (plan.create) {
    onStage("create");
    const response = await operations.create(plan.create);
    result = { page: response.data, media: { ...emptyMedia } };
    acknowledge(result);
  }
  if (!result) throw new Error("Missing page identity");
  // Use a local non-null state to preserve TypeScript narrowing across callbacks.
  let current: SavedPage = result;
  if (plan.update) {
    ensureActive();
    onStage("content");
    current = { ...current, page: (await operations.update(current.page.id, plan.update)).data };
    acknowledge(current);
  }
  if (plan.seo) {
    ensureActive();
    onStage("seo");
    current = { ...current, page: (await operations.seo(current.page.id, plan.seo)).data };
    acknowledge(current);
  }
  if (plan.media) {
    ensureActive();
    onStage("media");
    current = { ...current, media: (await operations.media(current.page.id, plan.media)).data };
    acknowledge(current);
  }
  return current;
}
