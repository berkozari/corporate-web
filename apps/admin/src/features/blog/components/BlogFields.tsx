import type { Dispatch, SetStateAction } from "react";
import { BlogRichTextEditor } from "./BlogRichTextEditor";
import type { BlogKind } from "../services/blog.api";
import type { BlogForm } from "../utils/blog-form";
import { BlogChoicePicker } from "./BlogChoicePicker";
const field = "w-full rounded-md border border-input bg-background px-3 py-2 text-sm";
export function BlogFields({
  scope,
  kind,
  locale,
  form,
  onChange,
  onValidity,
  disabled,
  editorVersion,
}: {
  scope: string;
  kind: BlogKind;
  locale: "EN" | "TR";
  form: BlogForm;
  onChange: Dispatch<SetStateAction<BlogForm>>;
  onValidity: (valid: boolean) => void;
  disabled: boolean;
  editorVersion: number;
}) {
  const isPost = kind === "blog-posts";
  const isAuthor = kind === "blog-authors";
  const fields: {
    key:
      | "title"
      | "slug"
      | "excerpt"
      | "seoTitle"
      | "seoDescription"
      | "displayName"
      | "userId"
      | "name"
      | "description";
    label: string;
    max: number;
    area?: boolean;
    required?: boolean;
  }[] = isPost
    ? [
        { key: "title", label: "Title", max: 255, required: true },
        { key: "slug", label: "Slug", max: 150, required: true },
        { key: "excerpt", label: "Excerpt", max: 500, area: true },
        { key: "seoTitle", label: "SEO title", max: 255 },
        { key: "seoDescription", label: "SEO description", max: 500, area: true },
      ]
    : isAuthor
      ? [
          { key: "displayName", label: "Display name", max: 120, required: true },
          { key: "slug", label: "Slug", max: 150, required: true },
          { key: "userId", label: "Linked user ID (optional UUID)", max: 36 },
        ]
      : [
          { key: "name", label: "Name", max: 255, required: true },
          { key: "slug", label: "Slug", max: 150, required: true },
          { key: "description", label: "Description", max: 500, area: true },
        ];
  return (
    <div className="space-y-3">
      {fields.map((item) => (
        <label className="grid gap-1 text-sm font-medium" key={item.key}>
          {locale} {item.label}
          {item.area ? (
            <textarea
              className={field}
              rows={3}
              maxLength={item.max}
              value={form[item.key]}
              onChange={(e) => onChange({ ...form, [item.key]: e.target.value })}
            />
          ) : (
            <input
              className={field}
              required={item.required}
              maxLength={item.max}
              value={form[item.key]}
              onChange={(e) => onChange({ ...form, [item.key]: e.target.value })}
            />
          )}
        </label>
      ))}
      {isPost && (
        <BlogRichTextEditor
          key={`${locale}:${editorVersion}`}
          label={`${locale} Blog content`}
          initialDocument={form.body}
          disabled={disabled}
          onChange={(change) => {
            onValidity(change.valid);
            if (change.valid) onChange((old) => ({ ...old, body: change.document }));
          }}
        />
      )}
      {isPost && locale === "EN" && (
        <>
          <BlogChoicePicker
            scope={scope}
            kind="blog-authors"
            label="Author"
            ids={form.authorId ? [form.authorId] : []}
            activeOnly
            disabled={disabled}
            onChange={(ids) => onChange({ ...form, authorId: ids[0] ?? "" })}
          />
          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              checked={form.isFeatured}
              onChange={(e) => onChange({ ...form, isFeatured: e.target.checked })}
            />
            Featured
          </label>
        </>
      )}
      {isAuthor && (
        <>
          <p className="text-xs text-muted-foreground">
            An optional existing user UUID links the profile without granting permissions.
          </p>
          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              checked={form.isActive}
              onChange={(e) => onChange({ ...form, isActive: e.target.checked })}
            />
            Active author
          </label>
        </>
      )}
    </div>
  );
}
