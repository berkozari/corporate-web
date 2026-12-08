import { useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useAuthStore } from "@/features/auth/hooks/useAuthStore";
import { sessionService } from "@/features/auth/services/session.service";
import { adminDataKeys } from "@/lib/admin-data-keys";
import { authStore } from "@/stores/auth.store";
import { getCurrentUser } from "@/services/api/authenticated-api";
import { getReadiness, listSessions, revokeSession } from "../services/dashboard.api";
import { ApiHealthCard } from "./ApiHealthCard";

function DashboardData({ scope }: { scope: string }) {
  const [page, setPage] = useState(1);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const lock = useRef(false);
  const client = useQueryClient();
  const readiness = useQuery({
    queryKey: adminDataKeys.readiness,
    queryFn: ({ signal }) => getReadiness(signal),
    staleTime: 15_000,
    retry: false,
  });
  const user = useQuery({
    queryKey: adminDataKeys.user(scope),
    queryFn: ({ signal }) => getCurrentUser(signal),
    retry: false,
  });
  const sessions = useQuery({
    queryKey: adminDataKeys.sessionPage(scope, page),
    queryFn: ({ signal }) => listSessions(page, signal),
    retry: false,
  });
  async function run(action: () => Promise<unknown>, refresh: boolean) {
    if (lock.current || authStore.getState().session?.scopeId !== scope) return;
    lock.current = true;
    setBusy(true);
    setError("");
    try {
      await action();
      if (refresh) setPage(1);
    } catch {
      setError(
        "The operation could not be confirmed. Refresh the session list before trying again.",
      );
    } finally {
      if (refresh && authStore.getState().session?.scopeId === scope)
        await client.invalidateQueries({ queryKey: adminDataKeys.sessions(scope) });
      lock.current = false;
      setBusy(false);
    }
  }
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold">Dashboard</h1>
        <p className="text-sm text-muted-foreground">Administration workspace</p>
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <ApiHealthCard />
        <Card>
          <CardHeader>
            <CardTitle>Readiness</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            <p role="status">
              {readiness.isFetching
                ? "Checking..."
                : readiness.isError
                  ? "Not ready or unavailable"
                  : readiness.isSuccess
                    ? "Ready"
                    : "Pending"}
            </p>
            <Button
              variant="outline"
              disabled={readiness.isFetching}
              onClick={() => void readiness.refetch()}
            >
              Refresh readiness
            </Button>
          </CardContent>
        </Card>
      </div>
      <Card>
        <CardHeader>
          <CardTitle>Current User</CardTitle>
        </CardHeader>
        <CardContent className="space-y-2">
          {user.isError ? (
            <p role="alert">Unable to verify user information.</p>
          ) : user.isPending ? (
            <p role="status">Loading user...</p>
          ) : (
            <>
              <p className="font-medium">{user.data.displayName}</p>
              <p className="text-sm break-all">{user.data.email}</p>
              <p className="text-sm text-muted-foreground">{user.data.role}</p>
            </>
          )}
          <Button variant="outline" disabled={user.isFetching} onClick={() => void user.refetch()}>
            Refresh user
          </Button>
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Active Sessions</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex flex-wrap gap-2">
            <Button
              variant="outline"
              disabled={busy || sessions.isFetching}
              onClick={() => void sessions.refetch()}
            >
              Refresh sessions
            </Button>
            <Button
              variant="destructive"
              disabled={busy || sessions.isError || sessions.isPending || sessions.isFetching}
              onClick={() => {
                if (window.confirm("Sign out of every session, including this one?"))
                  void run(() => sessionService.signOut(true), false);
              }}
            >
              Sign out everywhere
            </Button>
          </div>
          {error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}
          {sessions.isError ? (
            <p role="alert">Unable to load sessions.</p>
          ) : sessions.isPending ? (
            <p role="status">Loading sessions...</p>
          ) : (
            <>
              <p className="text-sm text-muted-foreground">
                {sessions.data.meta.pagination.total} active sessions
              </p>
              {sessions.data.data.map((session) => (
                <div
                  key={session.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-md border p-3"
                >
                  <div className="min-w-0 text-sm">
                    <p className="font-medium">
                      {session.isCurrent ? "Current session" : "Other session"}
                    </p>
                    <p>Created: {new Date(session.createdAt).toLocaleString()}</p>
                    <p>Last used: {new Date(session.lastUsedAt).toLocaleString()}</p>
                    <p>Expires: {new Date(session.expiresAt).toLocaleString()}</p>
                  </div>
                  {!session.isCurrent && (
                    <Button
                      variant="outline"
                      disabled={busy || sessions.isFetching}
                      onClick={() => {
                        if (window.confirm("Revoke this session?"))
                          void run(() => revokeSession(session), true);
                      }}
                    >
                      Revoke
                    </Button>
                  )}
                </div>
              ))}
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  variant="outline"
                  disabled={busy || page <= 1 || sessions.isFetching}
                  onClick={() => setPage(page - 1)}
                >
                  Previous
                </Button>
                <span className="text-sm">Page {page}</span>
                <Button
                  variant="outline"
                  disabled={
                    busy || !sessions.data.meta.pagination.hasNextPage || sessions.isFetching
                  }
                  onClick={() => setPage(page + 1)}
                >
                  Next
                </Button>
              </div>
            </>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
export function LiveDashboard() {
  const scope = useAuthStore((state) => state.session?.scopeId);
  return scope ? <DashboardData key={scope} scope={scope} /> : null;
}
