import { z } from "zod";
import {
  blogIdParamsSchema,
  blogPostListQuerySchema,
  blogAuthorListQuerySchema,
  blogTaxonomyListQuerySchema,
  blogPostListResponseSchema,
  blogAuthorListResponseSchema,
  blogTaxonomyListResponseSchema,
  blogPostDetailResponseSchema,
  blogAuthorDetailResponseSchema,
  blogTaxonomyDetailResponseSchema,
  blogPostTranslationListResponseSchema,
  blogCategoryTranslationListResponseSchema,
  blogTagTranslationListResponseSchema,
  blogPostTranslationResponseSchema,
  blogCategoryTranslationResponseSchema,
  blogTagTranslationResponseSchema,
  blogPostTranslationInputSchema,
  blogCategoryTranslationInputSchema,
  blogTagTranslationInputSchema,
  createBlogPostSchema,
  createBlogAuthorSchema,
  createBlogCategorySchema,
  createBlogTagSchema,
  updateBlogPostSchema,
  updateBlogAuthorSchema,
  updateBlogTaxonomySchema,
  blogPostMediaSchema,
  blogAuthorMediaSchema,
  blogPostMediaResponseSchema,
  blogAuthorMediaResponseSchema,
  blogPostRelationshipsResponseSchema,
  replaceBlogPostRelationshipsSchema,
  type BlogPostRelationshipsInput,
  type ReplaceBlogPostRelationshipsInput,
  type PaginationMeta,
} from "@corporate-web/contracts";
import { authenticatedRequest } from "@/services/api/authenticated-api";
import { queryKeys } from "@/lib/query-keys";

export type BlogKind = "blog-posts" | "blog-authors" | "blog-categories" | "blog-tags";
export type ChoiceKind = Exclude<BlogKind, "blog-posts">;
export type BlogParams = Record<string, string | number | boolean | undefined>;
export const blogLabels = {
  "blog-posts": { plural: "Blog Posts", single: "blog post" },
  "blog-authors": { plural: "Blog Authors", single: "blog author" },
  "blog-categories": { plural: "Blog Categories", single: "blog category" },
  "blog-tags": { plural: "Blog Tags", single: "blog tag" },
} as const;
export type BlogDetail =
  | z.infer<typeof blogPostDetailResponseSchema>["data"]
  | z.infer<typeof blogAuthorDetailResponseSchema>["data"]
  | z.infer<typeof blogTaxonomyDetailResponseSchema>["data"];
export type BlogTranslation =
  | z.infer<typeof blogPostTranslationResponseSchema>["data"]
  | z.infer<typeof blogCategoryTranslationResponseSchema>["data"]
  | z.infer<typeof blogTagTranslationResponseSchema>["data"];
export type BlogRow = { id: string; label: string; slug: string; flag: string; updatedAt: string };
export type BlogList = { rows: BlogRow[]; pagination: PaginationMeta };
export type BlogEditorData = {
  detail: BlogDetail;
  translation: BlogTranslation | null;
  mediaId: string | null;
  relationships: BlogPostRelationshipsInput;
};
export const emptyRelationships = (): BlogPostRelationshipsInput => ({
  categoryIds: [],
  tagIds: [],
});
const base = (kind: BlogKind) => `/admin/${kind}`;
const path = (kind: BlogKind, id: string) => `${base(kind)}/${blogIdParamsSchema.parse({ id }).id}`;
export const blogKeys = {
  root: (scope: string) => [...queryKeys.session.scope(scope), "blog"] as const,
  list: (scope: string, kind: BlogKind, params: BlogParams) =>
    [...blogKeys.root(scope), "list", kind, params] as const,
  editor: (scope: string, kind: BlogKind, id: string) =>
    [...blogKeys.root(scope), "editor", kind, id] as const,
  choice: (scope: string, kind: ChoiceKind, id: string) =>
    [...blogKeys.root(scope), "choice", kind, id] as const,
};
export async function listBlog(
  kind: BlogKind,
  params: BlogParams,
  signal: AbortSignal,
): Promise<BlogList> {
  if (kind === "blog-posts") {
    const r = await authenticatedRequest(base(kind), blogPostListResponseSchema, {
      params: blogPostListQuerySchema.parse(params),
      signal,
    });
    return {
      rows: r.data.map((x) => ({
        id: x.id,
        label: x.title,
        slug: x.slug,
        flag: x.isFeatured ? "Featured" : "Not featured",
        updatedAt: x.updatedAt,
      })),
      pagination: r.meta.pagination,
    };
  }
  if (kind === "blog-authors") {
    const r = await authenticatedRequest(base(kind), blogAuthorListResponseSchema, {
      params: blogAuthorListQuerySchema.parse(params),
      signal,
    });
    return {
      rows: r.data.map((x) => ({
        id: x.id,
        label: x.displayName,
        slug: x.slug,
        flag: x.isActive ? "Active" : "Inactive",
        updatedAt: x.updatedAt,
      })),
      pagination: r.meta.pagination,
    };
  }
  const r = await authenticatedRequest(base(kind), blogTaxonomyListResponseSchema, {
    params: blogTaxonomyListQuerySchema.parse(params),
    signal,
  });
  return {
    rows: r.data.map((x) => ({
      id: x.id,
      label: x.name,
      slug: x.slug,
      flag: "",
      updatedAt: x.updatedAt,
    })),
    pagination: r.meta.pagination,
  };
}
export async function getBlogChoice(
  kind: ChoiceKind,
  id: string,
  signal: AbortSignal,
): Promise<string> {
  if (kind === "blog-authors")
    return (await authenticatedRequest(path(kind, id), blogAuthorDetailResponseSchema, { signal }))
      .data.displayName;
  return (await authenticatedRequest(path(kind, id), blogTaxonomyDetailResponseSchema, { signal }))
    .data.name;
}
export async function getBlogEditor(
  kind: BlogKind,
  id: string,
  signal: AbortSignal,
): Promise<BlogEditorData> {
  const endpoint = path(kind, id);
  if (kind === "blog-posts") {
    const [detail, translations, media, relationships] = await Promise.all([
      authenticatedRequest(endpoint, blogPostDetailResponseSchema, { signal }),
      authenticatedRequest(`${endpoint}/translations`, blogPostTranslationListResponseSchema, {
        signal,
      }),
      authenticatedRequest(`${endpoint}/media`, blogPostMediaResponseSchema, { signal }),
      authenticatedRequest(`${endpoint}/relationships`, blogPostRelationshipsResponseSchema, {
        signal,
      }),
    ]);
    return {
      detail: detail.data,
      translation: translations.data[0] ?? null,
      mediaId: media.data.coverMediaId,
      relationships: relationships.data,
    };
  }
  if (kind === "blog-authors") {
    const [detail, media] = await Promise.all([
      authenticatedRequest(endpoint, blogAuthorDetailResponseSchema, { signal }),
      authenticatedRequest(`${endpoint}/media`, blogAuthorMediaResponseSchema, { signal }),
    ]);
    return {
      detail: detail.data,
      translation: null,
      mediaId: media.data.photoMediaId,
      relationships: emptyRelationships(),
    };
  }
  const [detail, translations] = await Promise.all([
    authenticatedRequest(endpoint, blogTaxonomyDetailResponseSchema, { signal }),
    kind === "blog-categories"
      ? authenticatedRequest(
          `${endpoint}/translations`,
          blogCategoryTranslationListResponseSchema,
          { signal },
        )
      : authenticatedRequest(`${endpoint}/translations`, blogTagTranslationListResponseSchema, {
          signal,
        }),
  ]);
  return {
    detail: detail.data,
    translation: translations.data[0] ?? null,
    mediaId: null,
    relationships: emptyRelationships(),
  };
}
export async function saveBlog(
  kind: BlogKind,
  id: string | null,
  input: unknown,
): Promise<BlogDetail> {
  const endpoint = id ? path(kind, id) : base(kind);
  const method = id ? "PATCH" : "POST";
  if (kind === "blog-posts")
    return (
      await authenticatedRequest(endpoint, blogPostDetailResponseSchema, {
        method,
        data: (id ? updateBlogPostSchema : createBlogPostSchema).parse(input),
      })
    ).data;
  if (kind === "blog-authors")
    return (
      await authenticatedRequest(endpoint, blogAuthorDetailResponseSchema, {
        method,
        data: (id ? updateBlogAuthorSchema : createBlogAuthorSchema).parse(input),
      })
    ).data;
  return (
    await authenticatedRequest(endpoint, blogTaxonomyDetailResponseSchema, {
      method,
      data: (id
        ? updateBlogTaxonomySchema
        : kind === "blog-categories"
          ? createBlogCategorySchema
          : createBlogTagSchema
      ).parse(input),
    })
  ).data;
}
export async function saveBlogTranslation(
  kind: Exclude<BlogKind, "blog-authors">,
  id: string,
  input: unknown,
): Promise<BlogTranslation> {
  const endpoint = `${path(kind, id)}/translations/tr`;
  if (kind === "blog-posts")
    return (
      await authenticatedRequest(endpoint, blogPostTranslationResponseSchema, {
        method: "PUT",
        data: blogPostTranslationInputSchema.parse(input),
      })
    ).data;
  if (kind === "blog-categories")
    return (
      await authenticatedRequest(endpoint, blogCategoryTranslationResponseSchema, {
        method: "PUT",
        data: blogCategoryTranslationInputSchema.parse(input),
      })
    ).data;
  return (
    await authenticatedRequest(endpoint, blogTagTranslationResponseSchema, {
      method: "PUT",
      data: blogTagTranslationInputSchema.parse(input),
    })
  ).data;
}
export function deleteBlogTranslation(kind: Exclude<BlogKind, "blog-authors">, id: string) {
  return authenticatedRequest(`${path(kind, id)}/translations/tr`, z.undefined(), {
    method: "DELETE",
  });
}
export function deleteBlog(kind: BlogKind, id: string) {
  return authenticatedRequest(path(kind, id), z.undefined(), { method: "DELETE" });
}
export async function saveBlogMedia(
  kind: "blog-posts" | "blog-authors",
  id: string,
  mediaId: string | null,
): Promise<string | null> {
  const endpoint = `${path(kind, id)}/media`;
  if (kind === "blog-posts")
    return (
      await authenticatedRequest(endpoint, blogPostMediaResponseSchema, {
        method: "PATCH",
        data: blogPostMediaSchema.parse({ coverMediaId: mediaId }),
      })
    ).data.coverMediaId;
  return (
    await authenticatedRequest(endpoint, blogAuthorMediaResponseSchema, {
      method: "PATCH",
      data: blogAuthorMediaSchema.parse({ photoMediaId: mediaId }),
    })
  ).data.photoMediaId;
}
export async function saveBlogRelationships(id: string, input: ReplaceBlogPostRelationshipsInput) {
  return (
    await authenticatedRequest(
      `${path("blog-posts", id)}/relationships`,
      blogPostRelationshipsResponseSchema,
      { method: "PUT", data: replaceBlogPostRelationshipsSchema.parse(input) },
    )
  ).data;
}
