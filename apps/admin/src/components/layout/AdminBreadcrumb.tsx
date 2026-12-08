import { ChevronRight } from "lucide-react";
import { Link, useLocation } from "react-router-dom";

import { getNavigationLabel } from "@/config/navigation";

export function AdminBreadcrumb() {
  const { pathname } = useLocation();
  const label = getNavigationLabel(pathname);

  return (
    <nav aria-label="Breadcrumb" className="min-w-0">
      <ol className="flex items-center gap-2 text-sm">
        <li className="hidden sm:block">
          <Link to="/" className="text-muted-foreground hover:text-foreground">
            Admin
          </Link>
        </li>

        <li className="hidden sm:block" aria-hidden="true">
          <ChevronRight className="size-4 text-muted-foreground" />
        </li>

        <li className="truncate font-medium" aria-current="page">
          {label}
        </li>
      </ol>
    </nav>
  );
}
