import { PageEditor } from "./PageEditor";
import { useEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  pageListQuerySchema,
  pageStatusSchema,
  type PageListQuery,
  type PageSummaryData,
} from "@corporate-web/contracts";
import { Button } from "@/components/ui/button";
import { useAuthStore } from "@/features/auth/hooks/useAuthStore";
import { authStore } from "@/stores/auth.store";
import { ApiError } from "@/services/api/api-error";
import {
  deletePage,
  getPage,
  listPages,
  pageKeys,
  publishPage,
  unpublishPage,
} from "../services/pages.api";
import { availablePageActions, buildPageListQuery, type PageAction } from "../utils/page-list";

const field = "w-full rounded-md border border-input bg-background px-3 py-2 text-sm";
const dateLabel = (date: string) => new Date(date).toLocaleString();
const actionLabel: Record<PageAction, string> = {
  publish: "Publish",
  unpublish: "Unpublish",
  delete: "Delete",
};
const active = (scope: string) =>
  authStore.getState().session?.scopeId === scope &&
  authStore.getState().session?.user.role === "ADMIN";

function PageDetails({ scope, id, close }: { scope: string; id: string; close: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const node = dialog.current;
    if (node && !node.open) node.showModal();
    return () => {
      if (node?.open) node.close();
    };
  }, []);
  const query = useQuery({
    queryKey: pageKeys.detail(scope, id),
    queryFn: ({ signal }) => getPage(id, signal),
    retry: false,
  });
  const page = query.data?.data;
  return (
    <dialog
      ref={dialog}
      onCancel={(event) => {
        event.preventDefault();
        close();
      }}
      aria-labelledby="page-detail-heading"
      className="m-auto max-h-[90vh] w-[min(92vw,720px)] space-y-4 overflow-auto rounded-lg border bg-background p-6 text-foreground shadow-xl backdrop:bg-black/50"
    >
      <div className="flex items-center justify-between gap-3">
        <h2 id="page-detail-heading" className="text-lg font-semibold">
          Page details
        </h2>
        <Button variant="outline" onClick={close}>
          Close
        </Button>
      </div>
      {query.isError ? (
        <p role="alert">Unable to load this page.</p>
      ) : !page ? (
        <p role="status">Loading page...</p>
      ) : (
        <>
          <h3 className="text-xl font-medium break-words">{page.title}</h3>
          <p className="text-sm break-all text-muted-foreground">
            /{page.slug} · {page.status}
          </p>
          <dl className="grid gap-2 text-sm sm:grid-cols-2">
            <div>
              <dt>Created</dt>
              <dd>{dateLabel(page.createdAt)}</dd>
            </div>
            <div>
              <dt>Updated</dt>
              <dd>{dateLabel(page.updatedAt)}</dd>
            </div>
            <div>
              <dt>Published</dt>
              <dd>{page.publishedAt ? dateLabel(page.publishedAt) : "Not published"}</dd>
            </div>
            <div>
              <dt>SEO title</dt>
              <dd className="break-words">{page.seoTitle ?? "Automatic"}</dd>
            </div>
            <div className="sm:col-span-2">
              <dt>SEO description</dt>
              <dd className="break-words">{page.seoDescription ?? "Automatic"}</dd>
            </div>
          </dl>
          <section className="space-y-2">
            <h3 className="font-medium">Content</h3>
            <p className="rounded-md border p-3 text-sm break-words whitespace-pre-wrap">
              {page.body || "No content"}
            </p>
          </section>
        </>
      )}
    </dialog>
  );
}

function Library({ scope }: { scope: string }) {
  const client = useQueryClient();
  const [editor, setEditor] = useState<{ id: string | null } | null>(null);
  const [search, setSearch] = useState("");
  const [appliedSearch, setAppliedSearch] = useState("");
  const [status, setStatus] = useState<PageListQuery["status"]>();
  const [sortBy, setSortBy] = useState<PageListQuery["sortBy"]>("updatedAt");
  const [sortOrder, setSortOrder] = useState<PageListQuery["sortOrder"]>("desc");
  const [page, setPage] = useState(1);
  const [detailId, setDetailId] = useState<string | null>(null);
  const [confirmation, setConfirmation] = useState<{
    page: PageSummaryData;
    action: PageAction;
  } | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const lock = useRef(false);
  const params = buildPageListQuery(page, appliedSearch, status, sortBy, sortOrder);
  const query = useQuery({
    queryKey: pageKeys.list(scope, params),
    queryFn: ({ signal }) => listPages(params, signal),
    retry: false,
  });
  const pagination = query.data?.meta.pagination;
  async function confirm() {
    if (!confirmation || lock.current || !active(scope)) return;
    const { page: selected, action } = confirmation;
    lock.current = true;
    setBusy(true);
    setError("");
    setMessage("");
    try {
      if (action === "publish") await publishPage(selected.id);
      else if (action === "unpublish") await unpublishPage(selected.id);
      else await deletePage(selected.id);
      if (active(scope)) {
        setMessage(`${actionLabel[action]} completed.`);
        if (action === "delete" && detailId === selected.id) setDetailId(null);
        setPage(1);
      }
    } catch (cause) {
      if (active(scope))
        setError(
          cause instanceof ApiError && cause.status === 409
            ? "The page state changed or publication was rejected. Review the current page before retrying."
            : cause instanceof ApiError && cause.status === 429
              ? "Request limit reached. Try again later."
              : "The operation could not be confirmed. Refresh the list before retrying.",
        );
    } finally {
      if (active(scope)) {
        setConfirmation(null);
        // Reconcile after ambiguous network outcomes as well as success.
        await client.invalidateQueries({ queryKey: pageKeys.root(scope) });
      }
      lock.current = false;
      setBusy(false);
    }
  }
  if (editor)
    return (
      <PageEditor
        key={editor.id ?? "new"}
        scope={scope}
        id={editor.id}
        close={() => {
          setEditor(null);
          if (active(scope)) void query.refetch();
        }}
      />
    );
  return (
    <div className="space-y-5">
      <header>
        <h1 className="text-2xl font-semibold">Pages</h1>
        <p className="text-sm text-muted-foreground">
          Manage corporate pages and publication status.
        </p>
      </header>
      <Button
        type="button"
        disabled={busy || !!confirmation}
        onClick={() => setEditor({ id: null })}
      >
        Create page
      </Button>
      <div className="flex flex-wrap items-end gap-3">
        <form
          className="flex items-end gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            const checked = pageListQuerySchema.safeParse({
              ...(search.trim() ? { search: search.trim() } : {}),
            });
            if (!checked.success) {
              setError("Invalid search text.");
              return;
            }
            setError("");
            setAppliedSearch(checked.data.search ?? "");
            setPage(1);
          }}
        >
          <label className="text-sm">
            Search
            <input
              className={field}
              maxLength={100}
              value={search}
              disabled={busy}
              onChange={(event) => setSearch(event.target.value)}
            />
          </label>
          <Button type="submit" disabled={busy}>
            Search
          </Button>
        </form>
        <label className="text-sm">
          Status
          <select
            className={field}
            value={status ?? ""}
            disabled={busy}
            onChange={(event) => {
              setStatus(
                event.target.value ? pageStatusSchema.parse(event.target.value) : undefined,
              );
              setPage(1);
            }}
          >
            <option value="">All statuses</option>
            {pageStatusSchema.options.map((value) => (
              <option key={value}>{value}</option>
            ))}
          </select>
        </label>
        <label className="text-sm">
          Sort by
          <select
            className={field}
            value={sortBy}
            disabled={busy}
            onChange={(event) => {
              setSortBy(pageListQuerySchema.parse({ sortBy: event.target.value }).sortBy);
              setPage(1);
            }}
          >
            <option value="updatedAt">Last updated</option>
            <option value="createdAt">Created</option>
            <option value="title">Title</option>
            <option value="slug">Slug</option>
          </select>
        </label>
        <label className="text-sm">
          Order
          <select
            className={field}
            value={sortOrder}
            disabled={busy}
            onChange={(event) => {
              setSortOrder(pageListQuerySchema.parse({ sortOrder: event.target.value }).sortOrder);
              setPage(1);
            }}
          >
            <option value="desc">Descending</option>
            <option value="asc">Ascending</option>
          </select>
        </label>
        <Button
          variant="outline"
          disabled={busy}
          onClick={() => {
            setSearch("");
            setAppliedSearch("");
            setStatus(undefined);
            setSortBy("updatedAt");
            setSortOrder("desc");
            setPage(1);
          }}
        >
          Reset filters
        </Button>
        <Button
          variant="outline"
          disabled={busy || query.isFetching}
          onClick={() => void query.refetch()}
        >
          Refresh
        </Button>
      </div>
      {message && <p role="status">{message}</p>}
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      {confirmation && (
        <section aria-labelledby="page-action-heading" className="space-y-3 rounded-lg border p-4">
          <h2 id="page-action-heading" className="font-semibold">
            {actionLabel[confirmation.action]} page?
          </h2>
          <p className="text-sm break-words">
            {confirmation.page.title} —{" "}
            {confirmation.action === "delete"
              ? "This permanently removes the draft and its media references, not the media files."
              : confirmation.action === "publish"
                ? "This page becomes eligible for public rendering."
                : "This page returns to draft and is no longer eligible for public rendering."}
          </p>
          <div className="flex gap-2">
            <Button variant="outline" disabled={busy} onClick={() => setConfirmation(null)}>
              Cancel
            </Button>
            <Button
              variant={confirmation.action === "delete" ? "destructive" : "default"}
              disabled={busy}
              onClick={() => void confirm()}
            >
              Confirm {confirmation.action}
            </Button>
          </div>
        </section>
      )}
      {query.isError ? (
        <p role="alert">Unable to load pages. Refresh to retry.</p>
      ) : query.isPending ? (
        <p role="status">Loading pages...</p>
      ) : (
        <>
          <p className="text-sm text-muted-foreground">{pagination?.total ?? 0} pages</p>
          {query.data.data.length === 0 ? (
            <p className="rounded-lg border p-6 text-sm text-muted-foreground">No pages found.</p>
          ) : (
            <div className="overflow-x-auto rounded-lg border">
              <table className="w-full text-left text-sm">
                <caption className="sr-only">Corporate pages</caption>
                <thead className="bg-muted/50">
                  <tr>
                    <th scope="col" className="p-3">
                      Title
                    </th>
                    <th scope="col" className="p-3">
                      Slug
                    </th>
                    <th scope="col" className="p-3">
                      Status
                    </th>
                    <th scope="col" className="p-3">
                      Updated
                    </th>
                    <th scope="col" className="p-3">
                      Actions
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {query.data.data.map((item) => (
                    <tr key={item.id} className="border-t">
                      <td className="max-w-64 p-3 font-medium break-words">{item.title}</td>
                      <td className="max-w-48 p-3 break-all">/{item.slug}</td>
                      <td className="p-3">
                        <span className="rounded-md border px-2 py-1 text-xs font-medium">
                          {item.status}
                        </span>
                      </td>
                      <td className="p-3 whitespace-nowrap">{dateLabel(item.updatedAt)}</td>
                      <td className="p-3">
                        <div className="flex flex-wrap gap-2">
                          <Button
                            size="sm"
                            variant="outline"
                            disabled={busy || !!confirmation}
                            onClick={() => setDetailId(item.id)}
                          >
                            Details
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            disabled={busy || !!confirmation}
                            onClick={() => setEditor({ id: item.id })}
                          >
                            Edit
                          </Button>
                          {availablePageActions(item.status).map((action) => (
                            <Button
                              key={action}
                              size="sm"
                              variant={action === "delete" ? "destructive" : "outline"}
                              disabled={busy || !!confirmation || query.isFetching}
                              onClick={() => {
                                setError("");
                                setMessage("");
                                setConfirmation({ page: item, action });
                              }}
                            >
                              {actionLabel[action]}
                            </Button>
                          ))}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <div className="flex items-center gap-3">
            <Button
              variant="outline"
              disabled={page <= 1 || busy || query.isFetching}
              onClick={() => setPage((current) => Math.max(1, current - 1))}
            >
              Previous
            </Button>
            <span>Page {page}</span>
            <Button
              variant="outline"
              disabled={page >= 10000 || !pagination?.hasNextPage || busy || query.isFetching}
              onClick={() => setPage((current) => current + 1)}
            >
              Next
            </Button>
          </div>
        </>
      )}
      {detailId && (
        <PageDetails key={detailId} scope={scope} id={detailId} close={() => setDetailId(null)} />
      )}
    </div>
  );
}
export function PageList() {
  const scope = useAuthStore((state) => state.session?.scopeId);
  const role = useAuthStore((state) => state.session?.user.role);
  return scope && role === "ADMIN" ? <Library key={scope} scope={scope} /> : null;
}
