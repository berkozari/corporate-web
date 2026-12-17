import { Users, CircleHelp, MessageSquareQuote, Building2 } from "lucide-react";
import { BriefcaseBusiness, FolderKanban, FileText } from "lucide-react";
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
    label: "Monitoring",
    href: "/monitoring",
    icon: LayoutDashboard,
    requiredPermissions: [permissions.monitoring.read],
  },
  {
    label: "Analytics",
    href: "/analytics",
    icon: LayoutDashboard,
    requiredPermissions: [permissions.analytics.read],
  },
  {
    label: "Audit Logs",
    href: "/audit-logs",
    icon: FileText,
    requiredPermissions: [permissions.auditLogs.read],
  },
  {
    label: "Navigation",
    href: "/navigation",
    icon: FolderKanban,
    requiredPermissions: [permissions.navigation.read],
  },
  {
    label: "Site Configuration",
    href: "/site-configuration",
    icon: Settings,
    requiredPermissions: [permissions.settings.read],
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
  {
    label: "Services",
    href: "/services",
    icon: BriefcaseBusiness,
    requiredPermissions: [permissions.services.read],
  },
  {
    label: "Projects & Portfolio",
    href: "/projects",
    icon: FolderKanban,
    requiredPermissions: [permissions.projects.read],
  },
  {
    label: "Case Studies",
    href: "/case-studies",
    icon: FileText,
    requiredPermissions: [permissions.caseStudies.read],
  },
  {
    label: "Team Members",
    href: "/team-members",
    icon: Users,
    requiredPermissions: [permissions.teamMembers.read],
  },
  {
    label: "FAQs",
    href: "/faqs",
    icon: CircleHelp,
    requiredPermissions: [permissions.faqs.read],
  },
  {
    label: "Testimonials",
    href: "/testimonials",
    icon: MessageSquareQuote,
    requiredPermissions: [permissions.testimonials.read],
  },
  {
    label: "Clients",
    href: "/clients",
    icon: Building2,
    requiredPermissions: [permissions.clients.read],
  },
  {
    label: "Blog Posts",
    href: "/blog-posts",
    icon: FileText,
    requiredPermissions: [permissions.blogPosts.read],
  },
  {
    label: "Blog Authors",
    href: "/blog-authors",
    icon: Users,
    requiredPermissions: [permissions.blogAuthors.read],
  },
  {
    label: "Blog Categories",
    href: "/blog-categories",
    icon: FolderKanban,
    requiredPermissions: [permissions.blogCategories.read],
  },
  {
    label: "Blog Tags",
    href: "/blog-tags",
    icon: FileText,
    requiredPermissions: [permissions.blogTags.read],
  },
  {
    label: "Contact Submissions",
    href: "/contact-submissions",
    icon: MessageSquareQuote,
    requiredPermissions: [permissions.contactSubmissions.read],
  },
  {
    label: "Job Openings",
    href: "/job-openings",
    icon: BriefcaseBusiness,
    requiredPermissions: [permissions.jobOpenings.read],
  },
  {
    label: "Job Applications",
    href: "/job-applications",
    icon: Users,
    requiredPermissions: [permissions.jobApplications.read],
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
