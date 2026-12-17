import { useQuery } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useAuthStore } from "@/features/auth/hooks/useAuthStore";
import { getMonitoring } from "@/features/monitoring/services/monitoring.api";
const show = (value: number | null | undefined) =>
  value == null ? "Unavailable" : value.toLocaleString();
function MonitoringWorkspace({ scope }: { scope: string }) {
  const query = useQuery({
    queryKey: ["session", scope, "monitoring"],
    queryFn: ({ signal }) => getMonitoring(signal),
    retry: false,
    gcTime: 0,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });
  const data = query.isError ? undefined : query.data?.data;
  return (
    <section className="space-y-4">
      <div className="flex items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold">System Monitoring</h1>
        <Button variant="outline" disabled={query.isFetching} onClick={() => void query.refetch()}>
          Refresh
        </Button>
      </div>
      <p className="text-sm text-muted-foreground">
        Read-only operational snapshot. Server cache: 10 seconds. No job payloads or personal data.
      </p>
      {query.isPending && <p role="status">Loading monitoring...</p>}
      {query.isError && (
        <p role="alert">
          Monitoring could not be loaded. Authentication or an infrastructure dependency may be
          unavailable.
        </p>
      )}
      {data && (
        <>
          <p className="text-sm">
            Sampled at: {data.sampledAt} (UTC){query.isFetching ? " · Refreshing…" : ""}
          </p>
          <div className="grid gap-3 sm:grid-cols-3">
            {[
              { label: "API response", value: "Available" },
              { label: "PostgreSQL", value: data.database ? "Available" : "Unavailable" },
              { label: "Redis", value: data.redis ? "Available" : "Unavailable" },
            ].map((item) => (
              <Card key={item.label}>
                <CardHeader>
                  <CardTitle>{item.label}</CardTitle>
                </CardHeader>
                <CardContent>{item.value}</CardContent>
              </Card>
            ))}
          </div>
          <Card>
            <CardHeader>
              <CardTitle>API process counters</CardTitle>
            </CardHeader>
            <CardContent>
              <dl className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {[
                  { label: "Uptime (seconds)", value: data.api.uptimeSeconds },
                  { label: "RSS (MiB)", value: Math.round(data.api.rssBytes / 1048576) },
                  { label: "Heap used (MiB)", value: Math.round(data.api.heapUsedBytes / 1048576) },
                  { label: "Finished HTTP responses", value: data.api.responses },
                  { label: "HTTP 4xx responses", value: data.api.clientErrors },
                  { label: "HTTP 5xx responses", value: data.api.serverErrors },
                ].map((row) => (
                  <div key={row.label}>
                    <dt className="text-sm text-muted-foreground">{row.label}</dt>
                    <dd className="text-xl font-semibold">{show(row.value)}</dd>
                  </div>
                ))}
              </dl>
              <p className="mt-3 text-sm text-muted-foreground">
                Counters reset on restart and are not aggregated across API instances.
              </p>
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle>Queues and worker connections</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead>
                    <tr>
                      {[
                        "Queue",
                        "Workers",
                        "Waiting",
                        "Active",
                        "Delayed",
                        "Failed",
                        "Completed",
                        "Prioritized",
                        "Waiting children",
                      ].map((h) => (
                        <th key={h} scope="col" className="p-2">
                          {h}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {data.queues.map((q) => (
                      <tr key={q.name}>
                        <th scope="row" className="p-2">
                          {q.name}
                        </th>
                        {[
                          q.workers,
                          q.counts?.waiting,
                          q.counts?.active,
                          q.counts?.delayed,
                          q.counts?.failed,
                          q.counts?.completed,
                          q.counts?.prioritized,
                          q.counts?.waitingChildren,
                        ].map((v, i) => (
                          <td key={i} className="p-2">
                            {show(v)}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <p className="mt-3 text-sm text-muted-foreground">
                Worker connection counts are not a heartbeat or proof of job execution. Redis
                permissions and queue configuration affect detection. Retained queue counts exclude
                automatically removed jobs.
              </p>
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle>Retained operational failures</CardTitle>
            </CardHeader>
            <CardContent>
              {data.retainedFailures ? (
                <dl className="grid gap-3 sm:grid-cols-2">
                  {[
                    { label: "Failed media assets", value: data.retainedFailures.mediaFailed },
                    {
                      label: "Failed email outbox entries",
                      value: data.retainedFailures.emailFailed,
                    },
                    {
                      label: "Uncertain email deliveries",
                      value: data.retainedFailures.emailUncertain,
                    },
                    {
                      label: "Blocked publication entries",
                      value: data.retainedFailures.publicationBlocked,
                    },
                  ].map((row) => (
                    <div key={row.label}>
                      <dt>{row.label}</dt>
                      <dd className="text-xl font-semibold">{show(row.value)}</dd>
                    </div>
                  ))}
                </dl>
              ) : (
                <p>Operational failure counts unavailable.</p>
              )}
              <p className="mt-3 text-sm text-muted-foreground">
                Current PostgreSQL record counts, not lifetime failure totals. No retries or
                mutations are performed here.
              </p>
            </CardContent>
          </Card>
        </>
      )}
    </section>
  );
}
export function MonitoringPage() {
  const scope = useAuthStore((state) => state.session?.scopeId);
  const role = useAuthStore((state) => state.session?.user.role);
  return scope && role === "ADMIN" ? <MonitoringWorkspace key={scope} scope={scope} /> : null;
}
