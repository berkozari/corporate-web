import type { BlogDocument, BlogPostRelationshipsInput } from "@corporate-web/contracts";
import type { BlogDetail, BlogKind, BlogTranslation } from "../services/blog.api";
export type BlogForm = {
  title: string;
  slug: string;
  excerpt: string;
  body: BlogDocument;
  seoTitle: string;
  seoDescription: string;
  authorId: string;
  isFeatured: boolean;
  displayName: string;
  userId: string;
  isActive: boolean;
  name: string;
  description: string;
};
export function blogForm(source?: BlogDetail | BlogTranslation | null): BlogForm {
  const result: BlogForm = {
    title: "",
    slug: source?.slug ?? "",
    excerpt: "",
    body: { type: "doc", content: [] },
    seoTitle: "",
    seoDescription: "",
    authorId: "",
    isFeatured: false,
    displayName: "",
    userId: "",
    isActive: true,
    name: "",
    description: "",
  };
  if (!source) return result;
  if ("title" in source) {
    return {
      ...result,
      title: source.title,
      excerpt: source.excerpt,
      body: source.body,
      seoTitle: source.seoTitle ?? "",
      seoDescription: source.seoDescription ?? "",
      ...("authorId" in source ? { authorId: source.authorId, isFeatured: source.isFeatured } : {}),
    };
  }
  if ("displayName" in source)
    return {
      ...result,
      displayName: source.displayName,
      userId: source.userId ?? "",
      isActive: source.isActive,
    };
  return { ...result, name: source.name, description: source.description };
}
export function blogPayload(
  kind: BlogKind,
  form: BlogForm,
  translation = false,
): Record<string, unknown> {
  if (kind === "blog-posts")
    return {
      title: form.title,
      slug: form.slug,
      excerpt: form.excerpt,
      body: form.body,
      seoTitle: form.seoTitle || null,
      seoDescription: form.seoDescription || null,
      ...(translation
        ? { locale: "tr" }
        : { authorId: form.authorId, isFeatured: form.isFeatured }),
    };
  if (kind === "blog-authors")
    return {
      displayName: form.displayName,
      slug: form.slug,
      userId: form.userId.trim() || null,
      isActive: form.isActive,
    };
  return {
    name: form.name,
    slug: form.slug,
    description: form.description,
    ...(translation ? { locale: "tr" } : {}),
  };
}
export function blogPatch(kind: BlogKind, next: BlogForm, previous: BlogForm) {
  const before = blogPayload(kind, previous);
  return Object.fromEntries(
    Object.entries(blogPayload(kind, next)).filter(
      ([key, value]) => JSON.stringify(value) !== JSON.stringify(before[key]),
    ),
  );
}
export function sameRelationships(a: BlogPostRelationshipsInput, b: BlogPostRelationshipsInput) {
  return (
    JSON.stringify([...a.categoryIds].sort()) === JSON.stringify([...b.categoryIds].sort()) &&
    JSON.stringify([...a.tagIds].sort()) === JSON.stringify([...b.tagIds].sort())
  );
}
