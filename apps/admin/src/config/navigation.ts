import { Files as PagesNavigationIcon } from "lucide-react";
import { Images as MediaLibraryIcon } from "lucide-react";
import { LayoutDashboard, Settings, type LucideIcon } from "lucide-react";

import { hasPermissions, permissions, type Permission } from "@/features/auth/utils/permissions";

export interface NavigationItem {
  label: string;
  href: string;
  icon: LucideIcon;
  requiredPermissions?: readonly Permission[];
}

export const adminNavigation: readonly NavigationItem[] = [
  {
    label: "Dashboard",
    href: "/",
    icon: LayoutDashboard,
  },
  {
    label: "Settings",
    href: "/settings",
    icon: Settings,
    requiredPermissions: [permissions.settings.read],
  },
  {
    label: "Media Library",
    href: "/media",
    icon: MediaLibraryIcon,
    requiredPermissions: [permissions.settings.read],
  },
  {
    label: "Pages",
    href: "/pages",
    icon: PagesNavigationIcon,
    requiredPermissions: [permissions.settings.read],
  },
];

export function getVisibleNavigation(role: unknown) {
  if (role !== "ADMIN" && role !== "EDITOR" && role !== "AUTHOR") {
    return [];
  }

  return adminNavigation.filter(
    (item) => !item.requiredPermissions || hasPermissions(role, item.requiredPermissions),
  );
}

export function getNavigationLabel(pathname: string): string {
  const normalized = pathname.replace(/\/+$/, "") || "/";

  return adminNavigation.find((item) => item.href === normalized)?.label ?? "Page not found";
}
