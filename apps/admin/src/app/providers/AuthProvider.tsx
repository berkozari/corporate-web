import { useEffect, useState, type PropsWithChildren } from "react";

import { Button } from "@/components/ui/button";
import { authStore } from "@/stores/auth.store";
import { sessionService } from "@/features/auth/services/session.service";
import { AUTH_BOUNDARY_KEY } from "@/features/auth/services/auth-coordination";

export function AuthProvider({ children }: PropsWithChildren) {
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let active = true;

    function handleStorage(event: StorageEvent) {
      if (event.key !== AUTH_BOUNDARY_KEY && event.key !== null) {
        return;
      }

      try {
        sessionService.observeBoundary();
      } catch {
        authStore.getState().clearSession(authStore.getState().generation, "unavailable");
      }
    }

    window.addEventListener("storage", handleStorage);

    const restore = attempt === 0 ? sessionService.bootstrap() : sessionService.refreshSession();

    void restore
      .then(() => {
        if (active) setFailed(false);
      })
      .catch(() => {
        if (active) {
          setFailed(authStore.getState().status !== "anonymous");
        }
      })
      .finally(() => {
        if (active) setReady(true);
      });

    return () => {
      active = false;
      window.removeEventListener("storage", handleStorage);
    };
  }, [attempt]);

  if (!ready) {
    return (
      <main role="status" className="flex min-h-screen items-center justify-center">
        <p className="text-sm text-muted-foreground">Checking your session...</p>
      </main>
    );
  }

  if (failed) {
    return (
      <main className="flex min-h-screen flex-col items-center justify-center gap-4 p-6">
        <h1 className="text-xl font-semibold">Session verification unavailable</h1>

        <p className="text-sm text-muted-foreground">Your session could not be restored.</p>

        <Button
          onClick={() => {
            setReady(false);
            setAttempt((value) => value + 1);
          }}
        >
          Retry session check
        </Button>

        <Button
          variant="outline"
          onClick={() => {
            authStore.getState().clearSession(authStore.getState().generation, "anonymous");

            setFailed(false);
          }}
        >
          Continue without restoring session
        </Button>
      </main>
    );
  }

  return <>{children}</>;
}
