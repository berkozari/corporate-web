import { ShieldX } from "lucide-react";
import { Link } from "react-router-dom";

export function ForbiddenPage() {
  return (
    <section className="flex min-h-[50vh] flex-col items-center justify-center gap-4 p-6 text-center">
      <ShieldX className="size-12 text-muted-foreground" aria-hidden="true" />

      <p className="text-sm text-muted-foreground">403 — Forbidden</p>

      <h1 className="text-2xl font-semibold">Access denied</h1>

      <p className="text-sm text-muted-foreground">
        You do not have permission to access this page.
      </p>

      <Link to="/" className="rounded-md bg-primary px-4 py-2 text-sm text-primary-foreground">
        Back to dashboard
      </Link>
    </section>
  );
}
