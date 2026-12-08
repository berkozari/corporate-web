import { Link } from "react-router-dom";

export function RouteErrorPage() {
  return (
    <main
      className="flex min-h-screen flex-col items-center justify-center gap-4 bg-background p-6 text-center"
      role="alert"
    >
      <p className="text-sm text-muted-foreground">Application error</p>

      <h1 className="text-3xl font-bold">Something went wrong</h1>

      <p className="max-w-md text-muted-foreground">
        The requested page could not be displayed. Please reload the application or return to the
        dashboard.
      </p>

      <div className="flex flex-wrap justify-center gap-3">
        <button
          type="button"
          className="rounded-md bg-primary px-4 py-2 text-primary-foreground"
          onClick={() => window.location.reload()}
        >
          Reload application
        </button>

        <Link to="/" className="rounded-md border px-4 py-2">
          Back to dashboard
        </Link>
      </div>
    </main>
  );
}
