import { Link } from "react-router-dom";

import { buttonVariants } from "@/components/ui/button";

export function NotFoundPage() {
  return (
    <div className="flex min-h-[60vh] flex-col items-center justify-center gap-4 text-center">
      <p className="text-sm text-muted-foreground">404 Error</p>

      <h1 className="text-3xl font-bold">Page not found</h1>

      <p className="text-muted-foreground">The requested admin page does not exist.</p>

      <Link to="/" className={buttonVariants()}>
        Back to dashboard
      </Link>
    </div>
  );
}
