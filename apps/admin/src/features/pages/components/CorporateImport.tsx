import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  corporateEditorialKinds,
  type CorporateEditorialKind,
  type CorporateImport as ImportInput,
} from "@corporate-web/contracts";
import { Button } from "@/components/ui/button";
import {
  contentConfig,
  contentKeys,
  listContent,
  recordLabel,
} from "@/features/corporate-content/services/content.api";

type Selection = Pick<ImportInput, "kind" | "ids" | "featuredOnly">;
export function CorporateImport({
  scope,
  disabled,
  onImport,
}: {
  scope: string;
  disabled: boolean;
  onImport: (selection: Selection) => void;
}) {
  const [open, setOpen] = useState(false);
  const [kind, setKind] = useState<CorporateEditorialKind>("services");
  const [search, setSearch] = useState("");
  const [applied, setApplied] = useState("");
  const [featuredOnly, setFeaturedOnly] = useState(false);
  const [page, setPage] = useState(1);
  const [ids, setIds] = useState<string[]>([]);
  const params = {
    page,
    limit: 20,
    sortBy: "position",
    sortOrder: "asc",
    isVisible: "true",
    ...(featuredOnly ? { isFeatured: "true" } : {}),
    ...(applied ? { search: applied } : {}),
  };
  const query = useQuery({
    queryKey: contentKeys.list(scope, kind, params),
    queryFn: ({ signal }) => listContent(kind, params, signal),
    enabled: open && !disabled,
    retry: false,
    staleTime: 0,
  });
  function clear() {
    setIds([]);
    setPage(1);
  }
  const currentIds = query.data?.data.map((row) => row.id) ?? [];
  const canImport =
    !disabled &&
    !query.isFetching &&
    !query.isError &&
    ids.length > 0 &&
    ids.every((id) => currentIds.includes(id));
  return (
    <section className="space-y-3 rounded-md border p-3">
      <h3 className="font-semibold">Import corporate content</h3>
      <p className="text-sm text-muted-foreground">
        Append a frozen bilingual copy of selected visible records to the saved draft. Review and
        publish separately. Re-import appends new blocks; remove outdated blocks explicitly. Save or
        discard local revision edits first.
      </p>
      <Button
        type="button"
        variant="outline"
        disabled={disabled}
        onClick={() => {
          setOpen(!open);
          clear();
        }}
      >
        {open ? "Close corporate selector" : "Choose corporate records"}
      </Button>
      {open && (
        <div className="space-y-2">
          <label className="grid gap-1 text-sm">
            Corporate module
            <select
              className="rounded border bg-background p-2"
              value={kind}
              disabled={disabled}
              onChange={(e) => {
                const value = corporateEditorialKinds.find((item) => item === e.target.value);
                if (value) {
                  setKind(value);
                  clear();
                }
              }}
            >
              {corporateEditorialKinds.map((value) => (
                <option key={value} value={value}>
                  {contentConfig[value].label}
                </option>
              ))}
            </select>
          </label>
          <label className="flex gap-2 text-sm">
            <input
              type="checkbox"
              checked={featuredOnly}
              disabled={disabled}
              onChange={(e) => {
                setFeaturedOnly(e.target.checked);
                clear();
              }}
            />
            Featured only
          </label>
          <div className="flex gap-2">
            <input
              aria-label="Search corporate records"
              className="min-w-0 flex-1 rounded border bg-background p-2"
              value={search}
              maxLength={100}
              disabled={disabled}
              onChange={(e) => setSearch(e.target.value)}
            />
            <Button
              type="button"
              disabled={disabled}
              onClick={() => {
                setApplied(search.trim());
                clear();
              }}
            >
              Search records
            </Button>
          </div>
          {query.isError ? (
            <p role="alert">
              Unable to load records.{" "}
              <Button
                type="button"
                variant="outline"
                disabled={disabled}
                onClick={() => void query.refetch()}
              >
                Retry
              </Button>
            </p>
          ) : query.isPending ? (
            <p role="status">Loading records...</p>
          ) : (
            <>
              {!query.data.data.length && <p>No visible records match.</p>}
              {query.data.data.map((row) => (
                <label key={row.id} className="flex items-start gap-2 text-sm">
                  <input
                    type="checkbox"
                    checked={ids.includes(row.id)}
                    disabled={
                      disabled || query.isFetching || (ids.length >= 10 && !ids.includes(row.id))
                    }
                    onChange={(e) => {
                      const checked = e.target.checked;
                      setIds((old) =>
                        checked
                          ? old.includes(row.id)
                            ? old
                            : [...old, row.id].slice(0, 10)
                          : old.filter((id) => id !== row.id),
                      );
                    }}
                  />
                  <span>
                    {recordLabel(kind, row)} · {row.position}
                    {row.isFeatured ? " · Featured" : ""}
                  </span>
                </label>
              ))}
              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  variant="outline"
                  disabled={disabled || query.isFetching || page <= 1}
                  onClick={() => {
                    setIds([]);
                    setPage(page - 1);
                  }}
                >
                  Previous records
                </Button>
                <span>Page {page}</span>
                <Button
                  type="button"
                  variant="outline"
                  disabled={
                    disabled ||
                    query.isFetching ||
                    page >= 10000 ||
                    !query.data.meta.pagination.hasNextPage
                  }
                  onClick={() => {
                    setIds([]);
                    setPage(page + 1);
                  }}
                >
                  Next records
                </Button>
              </div>
            </>
          )}
          <Button
            type="button"
            disabled={!canImport}
            onClick={() => {
              if (
                canImport &&
                window.confirm(
                  "Append selected records to the saved draft? This does not publish the page.",
                )
              )
                onImport({ kind, ids, featuredOnly });
            }}
          >
            Import selected ({ids.length}/10)
          </Button>
        </div>
      )}
    </section>
  );
}
