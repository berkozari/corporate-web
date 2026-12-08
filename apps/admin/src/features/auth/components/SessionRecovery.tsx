import { useRef, useState } from "react";
import { Link } from "react-router-dom";

import { Button } from "@/components/ui/button";
import { sessionService } from "../services/session.service";

export function SessionRecovery() {
  const lock = useRef(false);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  async function execute(action: () => Promise<void>) {
    if (lock.current) return;

    lock.current = true;
    setBusy(true);
    setFailed(false);

    try {
      await action();
    } catch {
      setFailed(true);
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }

  return (
    <main className="flex min-h-screen flex-col items-center justify-center gap-4 p-6 text-center">
      <h1 className="text-xl font-semibold">Session verification unavailable</h1>

      <p className="max-w-md text-sm text-muted-foreground">
        Your session could not be verified. Please retry or sign out.
      </p>

      {failed && (
        <p role="alert" className="text-sm text-destructive">
          The operation could not be confirmed. Please try again.
        </p>
      )}

      <Button disabled={busy} onClick={() => void execute(() => sessionService.refreshSession())}>
        Retry session check
      </Button>

      <Button
        variant="outline"
        disabled={busy}
        onClick={() => void execute(() => sessionService.signOut())}
      >
        Sign out
      </Button>

      {!busy && (
        <Link to="/login" className="text-sm underline">
          Sign in again
        </Link>
      )}
    </main>
  );
}
