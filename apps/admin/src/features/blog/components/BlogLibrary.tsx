import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import {
  blogLabels,
  blogKeys,
  listBlog,
  type BlogKind,
  type BlogParams,
} from "../services/blog.api";
import { BlogEditor } from "./BlogEditor";
import { BlogChoicePicker } from "./BlogChoicePicker";
const field = "rounded-md border border-input bg-background px-3 py-2 text-sm";
function Library({
  scope,
  kind,
  open,
}: {
  scope: string;
  kind: BlogKind;
  open: (id: string | null) => void;
}) {
  const isPost = kind === "blog-posts";
  const isAuthor = kind === "blog-authors";
  const [search, setSearch] = useState("");
  const [applied, setApplied] = useState("");
  const [page, setPage] = useState(1);
  const [flag, setFlag] = useState("");
  const [author, setAuthor] = useState<string[]>([]);
  const [category, setCategory] = useState<string[]>([]);
  const [tag, setTag] = useState<string[]>([]);
  const [sortBy, setSortBy] = useState(isPost ? "updatedAt" : isAuthor ? "displayName" : "name");
  const [sortOrder, setSortOrder] = useState(isPost ? "desc" : "asc");
  const params: BlogParams = {
    page,
    limit: 20,
    sortBy,
    sortOrder,
    ...(applied ? { search: applied } : {}),
    ...(flag && isPost ? { isFeatured: flag } : {}),
    ...(flag && isAuthor ? { isActive: flag } : {}),
    ...(isPost && author[0] ? { authorId: author[0] } : {}),
    ...(isPost && category[0] ? { categoryId: category[0] } : {}),
    ...(isPost && tag[0] ? { tagId: tag[0] } : {}),
  };
  const query = useQuery({
    queryKey: blogKeys.list(scope, kind, params),
    queryFn: ({ signal }) => listBlog(kind, params, signal),
    staleTime: 0,
    retry: false,
  });
  function reset() {
    setSearch("");
    setApplied("");
    setFlag("");
    setAuthor([]);
    setCategory([]);
    setTag([]);
    setSortBy(isPost ? "updatedAt" : isAuthor ? "displayName" : "name");
    setSortOrder(isPost ? "desc" : "asc");
    setPage(1);
  }
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">{blogLabels[kind].plural}</h1>
          <p className="text-sm text-muted-foreground">
            Manage editorial blog content. No public publishing in this workspace yet.
          </p>
        </div>
        <Button onClick={() => open(null)}>New {blogLabels[kind].single}</Button>
      </div>
      <form
        className="flex flex-wrap items-end gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          setApplied(search.trim());
          setPage(1);
        }}
      >
        <label className="grid gap-1 text-sm">
          Search
          <input
            className={field}
            maxLength={100}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </label>
        <Button type="submit">Search</Button>
        <Button type="button" variant="outline" onClick={reset}>
          Reset filters
        </Button>
      </form>
      <div className="flex flex-wrap gap-3">
        {(isPost || isAuthor) && (
          <label className="grid gap-1 text-sm">
            {isPost ? "Featured filter" : "Active filter"}
            <select
              className={field}
              value={flag}
              onChange={(e) => {
                setFlag(e.target.value);
                setPage(1);
              }}
            >
              <option value="">All</option>
              <option value="true">{isPost ? "Featured" : "Active"}</option>
              <option value="false">{isPost ? "Not featured" : "Inactive"}</option>
            </select>
          </label>
        )}
        <label className="grid gap-1 text-sm">
          Sort by
          <select
            className={field}
            value={sortBy}
            onChange={(e) => {
              setSortBy(e.target.value);
              setPage(1);
            }}
          >
            <option value={isPost ? "title" : isAuthor ? "displayName" : "name"}>
              Name / title
            </option>
            <option value="slug">Slug</option>
            <option value="createdAt">Created</option>
            <option value="updatedAt">Updated</option>
          </select>
        </label>
        <label className="grid gap-1 text-sm">
          Sort order
          <select
            className={field}
            value={sortOrder}
            onChange={(e) => {
              setSortOrder(e.target.value);
              setPage(1);
            }}
          >
            <option value="asc">Ascending</option>
            <option value="desc">Descending</option>
          </select>
        </label>
      </div>
      {isPost && (
        <div className="grid gap-2 lg:grid-cols-3">
          <BlogChoicePicker
            scope={scope}
            kind="blog-authors"
            label="Author filter"
            ids={author}
            onChange={(ids) => {
              setAuthor(ids);
              setPage(1);
            }}
          />
          <BlogChoicePicker
            scope={scope}
            kind="blog-categories"
            label="Category filter"
            ids={category}
            onChange={(ids) => {
              setCategory(ids);
              setPage(1);
            }}
          />
          <BlogChoicePicker
            scope={scope}
            kind="blog-tags"
            label="Tag filter"
            ids={tag}
            onChange={(ids) => {
              setTag(ids);
              setPage(1);
            }}
          />
        </div>
      )}
      {query.isFetching && <p role="status">Loading records…</p>}
      {query.isError && (
        <p role="alert">
          Unable to load records. <Button onClick={() => void query.refetch()}>Retry</Button>
        </p>
      )}
      {!query.isError && !query.isFetching && query.data && (
        <>
          {!query.data.rows.length ? (
            <p>No matching records.</p>
          ) : (
            <div className="overflow-x-auto rounded-lg border">
              <table className="w-full text-left text-sm">
                <thead className="bg-muted">
                  <tr>
                    <th className="p-3">Name / title</th>
                    <th className="p-3">Slug</th>
                    <th className="p-3">Flag</th>
                    <th className="p-3">Updated</th>
                    <th className="p-3">Action</th>
                  </tr>
                </thead>
                <tbody>
                  {query.data.rows.map((row) => (
                    <tr className="border-t" key={row.id}>
                      <td className="p-3 break-words">{row.label}</td>
                      <td className="p-3 break-all">{row.slug}</td>
                      <td className="p-3">{row.flag || "—"}</td>
                      <td className="p-3 whitespace-nowrap">
                        {new Date(row.updatedAt).toLocaleDateString()}
                      </td>
                      <td className="p-3">
                        <Button
                          variant="outline"
                          size="sm"
                          aria-label={`Edit ${row.label}`}
                          onClick={() => open(row.id)}
                        >
                          Edit
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <div className="flex flex-wrap items-center gap-3">
            <Button variant="outline" disabled={page <= 1} onClick={() => setPage(page - 1)}>
              Previous
            </Button>
            <span>
              Page {page} · {query.data.pagination.total} records
            </span>
            <Button
              variant="outline"
              disabled={!query.data.pagination.hasNextPage}
              onClick={() => setPage(page + 1)}
            >
              Next
            </Button>
          </div>
        </>
      )}
    </div>
  );
}
export function BlogLibrary({ scope, kind }: { scope: string; kind: BlogKind }) {
  const [editor, setEditor] = useState<{ id: string | null } | null>(null);
  return editor ? (
    <BlogEditor scope={scope} kind={kind} id={editor.id} close={() => setEditor(null)} />
  ) : (
    <Library scope={scope} kind={kind} open={(id) => setEditor({ id })} />
  );
}
