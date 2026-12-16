import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  contactSubmissionStatusSchema,
  jobOpeningStatusSchema,
  jobApplicationStatusSchema,
  jobEmploymentTypeSchema,
  jobWorkplaceTypeSchema,
} from "@corporate-web/contracts";
import { Button } from "@/components/ui/button";
import {
  blankFilters,
  listManagement,
  type ManagementKind,
  type Filters,
} from "../services/contact-career.api";
import { Pager, SelectField } from "./ManagementControls";
import { JobEditor } from "./JobEditor";
import { InboxEditor } from "./InboxEditor";
const labels = {
  "contact-submissions": "Contact Submissions",
  "job-openings": "Job Openings",
  "job-applications": "Job Applications",
};
const statuses = {
  "contact-submissions": contactSubmissionStatusSchema.options,
  "job-openings": jobOpeningStatusSchema.options,
  "job-applications": jobApplicationStatusSchema.options,
};
export function ManagementLibrary({ scope, kind }: { scope: string; kind: ManagementKind }) {
  const [filters, setFilters] = useState<Filters>(blankFilters);
  const [jobId, setJobId] = useState("");
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [revision, setRevision] = useState(0);
  const list = useQuery({
    queryKey: ["session", scope, "contact-career", kind, "list", filters, page, revision],
    queryFn: ({ signal }) => listManagement(kind, filters, page, signal),
    enabled: !selected && !creating,
    retry: false,
    gcTime: 0,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });
  function filter(field: keyof Filters, value: string) {
    setFilters((old) => ({ ...old, [field]: value }));
    setPage(1);
  }
  function reload() {
    setRevision((old) => old + 1);
  }
  function close() {
    setSelected(null);
    setCreating(false);
    reload();
  }
  if (kind === "job-openings" && (selected || creating))
    return (
      <JobEditor
        scope={scope}
        id={selected}
        revision={revision}
        close={close}
        reload={reload}
        created={(id) => {
          setSelected(id);
          setCreating(false);
          reload();
        }}
      />
    );
  if (kind !== "job-openings" && selected)
    return (
      <InboxEditor
        scope={scope}
        kind={kind}
        id={selected}
        revision={revision}
        reload={reload}
        close={close}
      />
    );
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold">{labels[kind]}</h1>
        {kind === "job-openings" && <Button onClick={() => setCreating(true)}>Create job</Button>}
      </div>
      <div className="flex flex-wrap items-end gap-3">
        <SelectField
          label="Status filter"
          name="status"
          options={statuses[kind]}
          value={filters.status}
          onChange={(value) => filter("status", value)}
        />
        {kind === "job-openings" ? (
          <>
            <SelectField
              label="Employment type"
              name="employmentType"
              options={jobEmploymentTypeSchema.options}
              value={filters.employmentType}
              onChange={(value) => filter("employmentType", value)}
            />
            <SelectField
              label="Workplace type"
              name="workplaceType"
              options={jobWorkplaceTypeSchema.options}
              value={filters.workplaceType}
              onChange={(value) => filter("workplaceType", value)}
            />
          </>
        ) : (
          <SelectField
            label="Locale"
            name="locale"
            options={["en", "tr"]}
            value={filters.locale}
            onChange={(value) => filter("locale", value)}
          />
        )}
        {kind === "job-applications" && (
          <form
            className="flex items-end gap-2"
            onSubmit={(event) => {
              event.preventDefault();
              filter("jobId", jobId.trim());
            }}
          >
            <label className="flex flex-col gap-1 text-sm">
              Job ID
              <input
                className="rounded border p-2"
                value={jobId}
                onChange={(event) => setJobId(event.target.value)}
                maxLength={36}
              />
            </label>
            <Button type="submit" variant="outline">
              Filter job
            </Button>
          </form>
        )}
        <Button
          type="button"
          variant="outline"
          onClick={() => {
            setFilters(blankFilters);
            setJobId("");
            setPage(1);
            reload();
          }}
        >
          Reset
        </Button>
      </div>
      {list.isError ? (
        <p role="alert">
          List unavailable. Check filters or retry.{" "}
          <Button onClick={() => void list.refetch()}>Retry</Button>
        </p>
      ) : list.isPending ? (
        <p role="status">Loading…</p>
      ) : (
        <>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b">
                  <th className="p-2">Record</th>
                  <th className="p-2">Status</th>
                  <th className="p-2">Created</th>
                  <th className="p-2">Action</th>
                </tr>
              </thead>
              <tbody>
                {list.data.rows.map((row) => (
                  <tr key={row.id} className="border-b">
                    <td className="p-2 break-all">{row.label}</td>
                    <td className="p-2">{row.status}</td>
                    <td className="p-2">{new Date(row.createdAt).toLocaleString()}</td>
                    <td className="p-2">
                      <Button type="button" variant="outline" onClick={() => setSelected(row.id)}>
                        Open
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {!list.data.rows.length && <p className="p-3">No records found.</p>}
          </div>
          <Pager pagination={list.data.pagination} onPage={setPage} />
        </>
      )}
    </div>
  );
}
