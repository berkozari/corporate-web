import { EditorialBatch } from "./EditorialBatch";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import {
  contentConfig,
  contentKeys,
  listContent,
  recordLabel,
  type ContentKind,
  type ContentSummary,
  type ListParams,
} from "../services/content.api";
import { ContentEditor } from "./ContentEditor";
import { RelationPicker } from "./RelationPicker";

const field = "rounded-md border border-input bg-background px-3 py-2 text-sm";
function List({
  scope,
  kind,
  open,
}: {
  scope: string;
  kind: ContentKind;
  open: (id: string | null) => void;
}) {
  const config = contentConfig[kind];
  const [batch, setBatch] = useState<ContentSummary[] | null>(null);
  const [notice, setNotice] = useState("");
  const [search, setSearch] = useState("");
  const [applied, setApplied] = useState("");
  const [visibility, setVisibility] = useState("");
  const [featured, setFeatured] = useState("");
  const [sortBy, setSortBy] = useState("position");
  const [sortOrder, setSortOrder] = useState("asc");
  const [page, setPage] = useState(1);
  const [relation, setRelation] = useState<string | null>(null);
  const params: ListParams = {
    page,
    limit: 20,
    sortBy,
    sortOrder,
    ...(applied ? { search: applied } : {}),
    ...(visibility ? { isVisible: visibility } : {}),
    ...(featured ? { isFeatured: featured } : {}),
    ...(relation && config.relation ? { [config.relation.field]: relation } : {}),
  };
  const query = useQuery({
    queryKey: contentKeys.list(scope, kind, params),
    queryFn: ({ signal }) => listContent(kind, params, signal),
    staleTime: 0,
    retry: false,
  });
  const pagination = query.data?.meta.pagination;
  if (batch)
    return (
      <EditorialBatch
        scope={scope}
        kind={kind}
        rows={batch}
        close={(saved) => {
          setBatch(null);
          setNotice(saved === undefined ? "" : `${saved} editorial records saved.`);
          void query.refetch();
        }}
      />
    );
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-2xl font-semibold">{config.label}</h1>
          <p className="text-sm text-muted-foreground">
            Manage editorial content. These records are not published by visibility alone.
          </p>
        </div>
        <Button onClick={() => open(null)}>New {config.singular}</Button>
      </div>
      {notice && <p role="status">{notice}</p>}
      <Button
        variant="outline"
        disabled={query.isFetching || query.isError || !query.data?.data.length}
        onClick={() => {
          if (query.data?.data.length) {
            setNotice("");
            setBatch(query.data.data);
          }
        }}
      >
        Edit ordering &amp; flags
      </Button>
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
            value={search}
            maxLength={100}
            onChange={(e) => setSearch(e.target.value)}
          />
        </label>
        <Button type="submit">Search</Button>
        <Button
          type="button"
          variant="outline"
          onClick={() => {
            setSearch("");
            setApplied("");
            setVisibility("");
            setFeatured("");
            setSortBy("position");
            setSortOrder("asc");
            setRelation(null);
            setPage(1);
          }}
        >
          Reset filters
        </Button>
      </form>
      <div className="flex flex-wrap gap-3">
        <label className="grid gap-1 text-sm">
          Visibility
          <select
            className={field}
            value={visibility}
            onChange={(e) => {
              setVisibility(e.target.value);
              setPage(1);
            }}
          >
            <option value="">All</option>
            <option value="true">Visible</option>
            <option value="false">Hidden</option>
          </select>
        </label>
        <label className="grid gap-1 text-sm">
          Featured
          <select
            className={field}
            value={featured}
            onChange={(e) => {
              setFeatured(e.target.value);
              setPage(1);
            }}
          >
            <option value="">All</option>
            <option value="true">Featured</option>
            <option value="false">Not featured</option>
          </select>
        </label>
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
            {config.sortFields.map((value) => (
              <option key={value} value={value}>
                {value}
              </option>
            ))}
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
      {config.relation && (
        <RelationPicker
          scope={scope}
          kind={config.relation.kind}
          label={`${config.relation.label} filter`}
          value={relation}
          required={false}
          immutable={false}
          disabled={false}
          onChange={(value) => {
            setRelation(value);
            setPage(1);
          }}
        />
      )}
      <Button variant="outline" disabled={query.isFetching} onClick={() => void query.refetch()}>
        Refresh
      </Button>
      {query.isError ? (
        <p role="alert">Unable to load content. Refresh to retry.</p>
      ) : query.isPending ? (
        <p role="status">Loading content...</p>
      ) : (
        <>
          <p className="text-sm text-muted-foreground">{pagination?.total ?? 0} records</p>
          {!query.data.data.length ? (
            <p>No matching records.</p>
          ) : (
            <div className="overflow-x-auto rounded-md border">
              <table className="w-full text-left text-sm">
                <thead className="bg-muted">
                  <tr>
                    {[
                      config.listHeading,
                      "Position",
                      "Visibility",
                      "Featured",
                      "Updated",
                      "Actions",
                    ].map((label) => (
                      <th key={label} scope="col" className="p-3">
                        {label}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {query.data.data.map((record) => (
                    <tr key={record.id} className="border-t">
                      <td className="max-w-xs p-3 break-words">
                        <p className="font-medium">{recordLabel(kind, record)}</p>
                        {config.secondaryField && (
                          <p className="text-muted-foreground">{record[config.secondaryField]}</p>
                        )}
                      </td>
                      <td className="p-3">{record.position}</td>
                      <td className="p-3">{record.isVisible ? "Visible" : "Hidden"}</td>
                      <td className="p-3">{record.isFeatured ? "Yes" : "No"}</td>
                      <td className="p-3">{new Date(record.updatedAt).toLocaleString()}</td>
                      <td className="p-3">
                        <Button
                          variant="outline"
                          aria-label={`Edit ${recordLabel(kind, record)}`}
                          onClick={() => open(record.id)}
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
          <div className="flex items-center gap-3">
            <Button
              variant="outline"
              disabled={page <= 1 || query.isFetching}
              onClick={() => setPage(page - 1)}
            >
              Previous
            </Button>
            <span>
              Page {page} of {Math.max(1, pagination?.totalPages ?? 1)}
            </span>
            <Button
              variant="outline"
              disabled={page >= 10000 || !pagination?.hasNextPage || query.isFetching}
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
export function ContentLibrary({ scope, kind }: { scope: string; kind: ContentKind }) {
  const [editor, setEditor] = useState<{ id: string | null } | null>(null);
  return editor ? (
    <ContentEditor scope={scope} kind={kind} id={editor.id} close={() => setEditor(null)} />
  ) : (
    <List scope={scope} kind={kind} open={(id) => setEditor({ id })} />
  );
}
