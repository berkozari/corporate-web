import { Building2 } from "lucide-react";
import { NavLink } from "react-router-dom";

import { appConfig } from "@/config/app";
import { getVisibleNavigation } from "@/config/navigation";
import { useAuthStore } from "@/features/auth/hooks/useAuthStore";
import { cn } from "@/lib/utils";

interface AdminSidebarProps {
  onNavigate?: () => void;
}

export function AdminSidebar({ onNavigate }: AdminSidebarProps) {
  const role = useAuthStore((state) => state.session?.user.role);
  const navigation = getVisibleNavigation(role);

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex items-center gap-3 border-b px-5 py-5">
        <div className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-primary text-primary-foreground">
          <Building2 className="size-5" aria-hidden="true" />
        </div>

        <div className="min-w-0">
          <p className="truncate text-sm font-semibold">{appConfig.name}</p>
          <p className="text-xs text-muted-foreground">Administration</p>
        </div>
      </div>

      <nav aria-label="Admin navigation" className="flex-1 space-y-1 overflow-y-auto p-4">
        <p className="px-3 pb-2 text-xs font-medium text-muted-foreground">Workspace</p>

        {navigation.map((item) => (
          <NavLink
            key={item.href}
            to={item.href}
            end
            onClick={onNavigate}
            className={({ isActive }) =>
              cn(
                "flex items-center gap-3 rounded-md px-3 py-2 text-sm font-medium transition-colors",
                isActive
                  ? "bg-accent text-accent-foreground"
                  : "text-muted-foreground hover:bg-accent hover:text-accent-foreground",
              )
            }
          >
            <item.icon className="size-4" aria-hidden="true" />
            {item.label}
          </NavLink>
        ))}
      </nav>

      <div className="border-t p-4 text-xs text-muted-foreground">corporate-web</div>
    </div>
  );
}
