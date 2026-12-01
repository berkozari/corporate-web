import { LayoutDashboard } from "lucide-react";
import { NavLink } from "react-router-dom";

import { appConfig } from "@/config/app";
import { cn } from "@/lib/utils";

const navigation = [
  {
    label: "Dashboard",
    href: "/",
    icon: LayoutDashboard,
  },
] as const;

interface AdminSidebarProps {
  onNavigate?: () => void;
}

export function AdminSidebar({ onNavigate }: AdminSidebarProps) {
  return (
    <div className="flex h-full flex-col">
      <div className="border-b px-6 py-5">
        <p className="text-lg font-semibold tracking-tight">{appConfig.name}</p>

        <p className="text-xs text-muted-foreground">Administration</p>
      </div>

      <nav aria-label="Admin navigation" className="flex-1 space-y-1 p-4">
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
