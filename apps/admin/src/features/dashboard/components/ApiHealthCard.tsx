import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

import { useApiHealth } from "../hooks/useApiHealth";

export function ApiHealthCard() {
  const query = useApiHealth();

  const isPaused = query.fetchStatus === "paused";

  const status = isPaused
    ? "Check paused"
    : query.isFetching
      ? "Checking"
      : query.isError
        ? "Unavailable"
        : query.isSuccess
          ? "Reachable"
          : "Pending";

  return (
    <Card>
      <CardHeader>
        <div className="flex items-center justify-between gap-4">
          <CardTitle>API Status</CardTitle>

          <Badge variant={query.isError ? "destructive" : "secondary"}>{status}</Badge>
        </div>

        <CardDescription>Corporate Web API connectivity</CardDescription>
      </CardHeader>

      <CardContent className="space-y-4">
        <div className="space-y-2" role="status">
          {isPaused ? (
            <p className="text-sm text-muted-foreground">API check is paused.</p>
          ) : query.isFetching ? (
            <p className="text-sm text-muted-foreground">Checking API connection...</p>
          ) : query.isError ? (
            <p className="text-sm text-destructive">API request failed. Please try again.</p>
          ) : query.isSuccess ? (
            <p className="text-sm font-medium">API is reachable.</p>
          ) : (
            <p className="text-sm text-muted-foreground">Waiting for API status.</p>
          )}

          {query.dataUpdatedAt > 0 && (
            <p className="text-xs text-muted-foreground">
              Last successful check: {new Date(query.dataUpdatedAt).toLocaleString()}
            </p>
          )}
        </div>

        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={query.isFetching || isPaused}
          onClick={() => void query.refetch()}
        >
          Refresh status
        </Button>
      </CardContent>
    </Card>
  );
}
