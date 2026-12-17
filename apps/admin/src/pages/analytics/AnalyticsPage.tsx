import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { analyticsReportQuerySchema, type AnalyticsReportQuery } from "@corporate-web/contracts";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useAuthStore } from "@/features/auth/hooks/useAuthStore";
import { getAnalyticsReport } from "@/features/analytics/services/analytics-report.api";
function initialRange(): AnalyticsReportQuery {
  const now = new Date();
  return {
    from: new Date(now.getTime() - 29 * 86_400_000).toISOString().slice(0, 10),
    to: now.toISOString().slice(0, 10),
  };
}
const inputClass = "w-full rounded-md border bg-background px-3 py-2 text-sm";
function Distribution({
  title,
  rows,
}: {
  title: string;
  rows: { label: string; value: number }[];
}) {
  const max = Math.max(1, ...rows.map((r) => r.value));
  return (
    <Card>
      <CardHeader>
        <CardTitle>{title}</CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        {rows.map((r) => (
          <div key={r.label}>
            <div className="flex justify-between text-sm">
              <span>{r.label}</span>
              <span>{r.value.toLocaleString()}</span>
            </div>
            <div className="h-2 rounded bg-muted" aria-hidden="true">
              <div
                className="h-2 rounded bg-primary"
                style={{ width: `${(100 * r.value) / max}%` }}
              />
            </div>
          </div>
        ))}
      </CardContent>
    </Card>
  );
}
function AnalyticsWorkspace({ scope }: { scope: string }) {
  const [filters, setFilters] = useState(initialRange);
  const [from, setFrom] = useState(filters.from);
  const [to, setTo] = useState(filters.to);
  const [locale, setLocale] = useState("");
  const [error, setError] = useState("");
  const query = useQuery({
    queryKey: ["session", scope, "analytics-report", filters],
    queryFn: ({ signal }) => getAnalyticsReport(filters, signal),
    retry: false,
    gcTime: 0,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });
  const data = query.isError ? undefined : query.data?.data;
  const max = Math.max(1, ...(data?.daily.map((row) => row.pageViews) ?? []));
  return (
    <section className="space-y-4">
      <h1 className="text-2xl font-semibold">Analytics</h1>
      <p className="text-sm text-muted-foreground">
        Optional client telemetry and retained operational counts. UTC dates. No visitor or session
        identity is collected.
      </p>
      <form
        className="grid gap-3 sm:grid-cols-3"
        onSubmit={(event) => {
          event.preventDefault();
          const result = analyticsReportQuerySchema.safeParse({
            from,
            to,
            ...(locale ? { locale } : {}),
          });
          if (!result.success) {
            setError("Choose a valid UTC date range of 1 to 90 days.");
            return;
          }
          setError("");
          setFilters(result.data);
        }}
      >
        <label className="text-sm">
          From (UTC)
          <input
            className={inputClass}
            type="date"
            value={from}
            onChange={(e) => setFrom(e.target.value)}
            required
          />
        </label>
        <label className="text-sm">
          To (UTC)
          <input
            className={inputClass}
            type="date"
            value={to}
            onChange={(e) => setTo(e.target.value)}
            required
          />
        </label>
        <label className="text-sm">
          Locale
          <select className={inputClass} value={locale} onChange={(e) => setLocale(e.target.value)}>
            <option value="">All locales</option>
            <option value="en">English</option>
            <option value="tr">Turkish</option>
          </select>
        </label>
        <div className="flex gap-2">
          <Button type="submit">Apply filters</Button>
          <Button
            type="button"
            variant="outline"
            disabled={query.isFetching}
            onClick={() => void query.refetch()}
          >
            Refresh
          </Button>
        </div>
      </form>
      {error && <p role="alert">{error}</p>}
      {query.isPending && <p role="status">Loading analytics...</p>}
      {query.isError && <p role="alert">Analytics could not be loaded.</p>}
      {data && (
        <>
          <p className="text-sm">
            Report: {data.from} – {data.to} · {data.locale ?? "All locales"}
            {query.isFetching ? " · Refreshing…" : ""}
          </p>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {[
              { label: "Page views (consented)", value: data.telemetry.pageViews },
              { label: "Contact conversion events", value: data.telemetry.contactEvents },
              { label: "Application conversion events", value: data.telemetry.applicationEvents },
              { label: "Retained contact submissions", value: data.retainedSubmissions.contacts },
              { label: "Retained job applications", value: data.retainedSubmissions.applications },
            ].map((item) => (
              <Card key={item.label}>
                <CardHeader>
                  <CardTitle>{item.label}</CardTitle>
                </CardHeader>
                <CardContent>
                  <p className="text-2xl font-semibold">{item.value.toLocaleString()}</p>
                </CardContent>
              </Card>
            ))}
          </div>
          {data.telemetry.pageViews +
            data.telemetry.contactEvents +
            data.telemetry.applicationEvents ===
            0 && <p>No consented analytics events in this period.</p>}
          <Card>
            <CardHeader>
              <CardTitle>Daily page views (UTC)</CardTitle>
            </CardHeader>
            <CardContent>
              <div aria-hidden="true" className="flex h-40 items-end gap-px border-b">
                {data.daily.map((row) => (
                  <div
                    key={row.day}
                    className="flex-1 bg-primary"
                    title={`${row.day}: ${row.pageViews}`}
                    style={{ height: `${(100 * row.pageViews) / max}%` }}
                  />
                ))}
              </div>
              <details className="mt-3">
                <summary className="cursor-pointer text-sm">Daily data table</summary>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead>
                      <tr>
                        {["Date", "Views", "Contact events", "Application events"].map((label) => (
                          <th scope="col" key={label} className="p-2">
                            {label}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {data.daily.map((row) => (
                        <tr key={row.day}>
                          <td className="p-2">{row.day}</td>
                          <td>{row.pageViews}</td>
                          <td>{row.contactEvents}</td>
                          <td>{row.applicationEvents}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </details>
            </CardContent>
          </Card>
          <div className="grid gap-4 lg:grid-cols-3">
            <Distribution
              title="Locales"
              rows={data.locales.map((r) => ({ label: r.locale, value: r.views }))}
            />
            <Distribution
              title="Page categories"
              rows={data.categories.map((r) => ({ label: r.category, value: r.views }))}
            />
            <Distribution
              title="Referrers"
              rows={data.referrers.map((r) => ({ label: r.referrer, value: r.views }))}
            />
          </div>
          <Card>
            <CardHeader>
              <CardTitle>Top content (up to 20)</CardTitle>
            </CardHeader>
            <CardContent>
              <p className="text-sm text-muted-foreground">
                Historical content IDs; titles may change or content may be removed.
              </p>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead>
                    <tr>
                      <th scope="col">Category</th>
                      <th scope="col">Content ID</th>
                      <th scope="col">Views</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.topContent.map((row) => (
                      <tr key={`${row.category}:${row.contentId}`}>
                        <td className="p-2">{row.category}</td>
                        <td className="p-2 break-all">{row.contentId}</td>
                        <td>{row.views}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {!data.topContent.length && <p>No detail content views.</p>}
            </CardContent>
          </Card>
          <p className="text-sm text-muted-foreground">
            Conversion events are approximate client measurements, not authoritative counts or
            unique visitors. Retained submissions exclude deleted records and may include users who
            declined analytics.
          </p>
        </>
      )}
    </section>
  );
}
export function AnalyticsPage() {
  const scope = useAuthStore((state) => state.session?.scopeId);
  const role = useAuthStore((state) => state.session?.user.role);
  return scope && role === "ADMIN" ? <AnalyticsWorkspace key={scope} scope={scope} /> : null;
}
