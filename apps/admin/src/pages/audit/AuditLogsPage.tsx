import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { useAuthStore } from "@/features/auth/hooks/useAuthStore";
import { listAuditLogs, type AuditFilters } from "@/features/audit/services/audit.api";
import { auditMethodSchema, auditPermissionSchema, type AuditLog } from "@corporate-web/contracts";
import { z } from "zod";
const initial: AuditFilters = { actorId: "", requestId: "", method: "", permission: "" };
const inputClass = "rounded-md border bg-background px-3 py-2 text-sm w-full";
function AuditWorkspace({ scope }: { scope: string }) {
  const [draft, setDraft] = useState<AuditFilters>(initial);
  const [filters, setFilters] = useState<AuditFilters>(initial);
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<AuditLog | null>(null);
  const [error, setError] = useState("");
  const query = useQuery({
    queryKey: ["session", scope, "audit-logs", page, filters],
    queryFn: ({ signal }) => listAuditLogs(page, filters, signal),
    retry: false,
    gcTime: 0,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });
  const data = query.data;
  function apply() {
    const next = {
      actorId: draft.actorId.trim(),
      requestId: draft.requestId.trim(),
      method: draft.method,
      permission: draft.permission.trim(),
    };
    if (
      (next.actorId && !z.uuid().safeParse(next.actorId).success) ||
      (next.requestId && !z.uuid().safeParse(next.requestId).success) ||
      (next.method && !auditMethodSchema.safeParse(next.method).success) ||
      (next.permission && !auditPermissionSchema.safeParse(next.permission).success)
    ) {
      setError("Invalid filter. Use UUIDs and a permission such as pages:update.");
      return;
    }
    setError("");
    setSelected(null);
    setPage(1);
    setFilters(next);
  }
  return (
    <section className="space-y-4">
      <h1 className="text-2xl font-semibold">Audit Logs</h1>
      <p className="text-sm text-muted-foreground">
        Read-only evidence of successful authorized administrative HTTP mutations. Records can
        arrive shortly after a response.
      </p>
      <form
        className="grid gap-3 md:grid-cols-2"
        onSubmit={(event) => {
          event.preventDefault();
          apply();
        }}
      >
        {(
          [
            ["actorId", "Actor ID"],
            ["requestId", "Request ID"],
            ["permission", "Permission"],
          ] as const
        ).map(([key, label]) => (
          <label key={key} className="space-y-1 text-sm">
            {label}
            <input
              className={inputClass}
              value={draft[key]}
              maxLength={80}
              onChange={(e) => setDraft((old) => ({ ...old, [key]: e.target.value }))}
            />
          </label>
        ))}
        <label className="space-y-1 text-sm">
          Method
          <select
            className={inputClass}
            value={draft.method}
            onChange={(e) => setDraft((old) => ({ ...old, method: e.target.value }))}
          >
            <option value="">All methods</option>
            {auditMethodSchema.options.map((method) => (
              <option key={method}>{method}</option>
            ))}
          </select>
        </label>
        <div className="flex gap-2">
          <Button type="submit">Apply filters</Button>
          <Button
            type="button"
            variant="outline"
            onClick={() => {
              setDraft(initial);
              setFilters(initial);
              setPage(1);
              setSelected(null);
              setError("");
            }}
          >
            Clear
          </Button>
          <Button
            type="button"
            variant="outline"
            onClick={() => {
              setSelected(null);
              void query.refetch();
            }}
          >
            Refresh
          </Button>
        </div>
      </form>
      {error && <p role="alert">{error}</p>}
      {query.isPending && <p role="status">Loading audit logs...</p>}
      {query.isError && <p role="alert">Audit logs could not be loaded.</p>}
      {!query.isError && data && (
        <>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr>
                  {["Time (UTC)", "Actor", "Method", "Permissions", "Status", "Details"].map(
                    (label) => (
                      <th key={label} scope="col" className="border-b p-2">
                        {label}
                      </th>
                    ),
                  )}
                </tr>
              </thead>
              <tbody>
                {data.data.map((row) => (
                  <tr key={row.id}>
                    <td className="border-b p-2">{row.occurredAt}</td>
                    <td className="border-b p-2">
                      {row.actorRole}
                      <br />
                      {row.actorId}
                    </td>
                    <td className="border-b p-2">{row.method}</td>
                    <td className="border-b p-2">{row.permissions.join(", ")}</td>
                    <td className="border-b p-2">{row.statusCode}</td>
                    <td className="border-b p-2">
                      <Button variant="outline" size="sm" onClick={() => setSelected(row)}>
                        View
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {data.data.length === 0 && <p>No audit records found.</p>}
          <div className="flex items-center gap-3">
            <Button
              variant="outline"
              disabled={!data.meta.pagination.hasPreviousPage || query.isFetching}
              onClick={() => {
                setSelected(null);
                setPage((old) => old - 1);
              }}
            >
              Previous
            </Button>
            <span>
              Page {page} · {data.meta.pagination.total} records
            </span>
            <Button
              variant="outline"
              disabled={!data.meta.pagination.hasNextPage || page >= 10000 || query.isFetching}
              onClick={() => {
                setSelected(null);
                setPage((old) => old + 1);
              }}
            >
              Next
            </Button>
          </div>
        </>
      )}
      {selected && !query.isError && (
        <section className="space-y-2 rounded-md border p-4" aria-label="Audit record details">
          <h2 className="font-semibold">Audit record details</h2>
          <dl className="text-sm break-all">
            {Object.entries(selected).map(([key, value]) => (
              <div key={key} className="grid gap-1 border-b py-2 sm:grid-cols-2">
                <dt>{key}</dt>
                <dd>{Array.isArray(value) ? value.join(", ") : String(value ?? "—")}</dd>
              </div>
            ))}
          </dl>
          <Button variant="outline" onClick={() => setSelected(null)}>
            Close details
          </Button>
        </section>
      )}
    </section>
  );
}
export function AuditLogsPage() {
  const scope = useAuthStore((state) => state.session?.scopeId);
  const role = useAuthStore((state) => state.session?.user.role);
  return scope && role === "ADMIN" ? <AuditWorkspace key={scope} scope={scope} /> : null;
}
