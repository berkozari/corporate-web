import { MonitoringPage } from "@/pages/monitoring/MonitoringPage";
import { AnalyticsPage } from "@/pages/analytics/AnalyticsPage";
import { AuditLogsPage } from "@/pages/audit/AuditLogsPage";
import { SiteConfigurationWithLegalPage } from "@/pages/site-configuration/SiteConfigurationWithLegalPage";
import { NavigationPage } from "@/pages/navigation/NavigationPage";
import { ContactCareerPage } from "@/pages/contact-career/ContactCareerPage";
import { BlogManagementPage } from "@/pages/blog/BlogManagementPage";
import { CorporateContentPage } from "@/pages/corporate-content/CorporateContentPage";
import { PagesPage } from "@/pages/pages/PagesPage";
import { MediaPage } from "@/pages/media/MediaPage";
import { GuestOnly, RequireAuth, RequirePermission } from "./guards";
import { permissions } from "@/features/auth/utils/permissions";
import { SettingsPage } from "@/pages/settings/SettingsPage";
import { LoginPage } from "@/pages/auth/LoginPage";
import { createBrowserRouter } from "react-router-dom";

import { AdminLayout } from "@/layout/AdminLayout";
import { DashboardPage } from "@/pages/dashboard/DashboardPage";
import { NotFoundPage } from "@/pages/error/NotFoundPage";
import { RouteErrorPage } from "@/pages/error/RouteErrorPage";

export const router = createBrowserRouter([
  {
    path: "/login",
    element: (
      <GuestOnly>
        <LoginPage />
      </GuestOnly>
    ),
    errorElement: <RouteErrorPage />,
  },
  {
    path: "/",
    element: (
      <RequireAuth>
        <AdminLayout />
      </RequireAuth>
    ),
    errorElement: <RouteErrorPage />,
    children: [
      {
        path: "monitoring",
        element: (
          <RequirePermission permissions={[permissions.monitoring.read]}>
            <MonitoringPage />
          </RequirePermission>
        ),
      },
      {
        path: "analytics",
        element: (
          <RequirePermission permissions={[permissions.analytics.read]}>
            <AnalyticsPage />
          </RequirePermission>
        ),
      },
      {
        path: "audit-logs",
        element: (
          <RequirePermission permissions={[permissions.auditLogs.read]}>
            <AuditLogsPage />
          </RequirePermission>
        ),
      },
      {
        path: "site-configuration",
        element: (
          <RequirePermission permissions={[permissions.settings.read]}>
            <SiteConfigurationWithLegalPage />
          </RequirePermission>
        ),
      },
      {
        path: "contact-submissions",
        element: (
          <RequirePermission permissions={[permissions.contactSubmissions.read]}>
            <ContactCareerPage kind="contact-submissions" />
          </RequirePermission>
        ),
      },
      {
        path: "job-openings",
        element: (
          <RequirePermission permissions={[permissions.jobOpenings.read]}>
            <ContactCareerPage kind="job-openings" />
          </RequirePermission>
        ),
      },
      {
        path: "job-applications",
        element: (
          <RequirePermission permissions={[permissions.jobApplications.read]}>
            <ContactCareerPage kind="job-applications" />
          </RequirePermission>
        ),
      },

      {
        path: "navigation",
        element: (
          <RequirePermission permissions={[permissions.navigation.read]}>
            <NavigationPage />
          </RequirePermission>
        ),
      },
      {
        path: "settings",
        element: (
          <RequirePermission permissions={[permissions.settings.read]}>
            <SettingsPage />
          </RequirePermission>
        ),
      },
      {
        path: "media",
        element: (
          <RequirePermission permissions={[permissions.settings.read]}>
            <MediaPage />
          </RequirePermission>
        ),
      },
      {
        index: true,
        element: <DashboardPage />,
      },
      {
        path: "*",
        element: <NotFoundPage />,
      },
      {
        path: "services",
        element: (
          <RequirePermission permissions={[permissions.services.read]}>
            <CorporateContentPage kind="services" />
          </RequirePermission>
        ),
      },
      {
        path: "projects",
        element: (
          <RequirePermission permissions={[permissions.projects.read]}>
            <CorporateContentPage kind="projects" />
          </RequirePermission>
        ),
      },
      {
        path: "case-studies",
        element: (
          <RequirePermission permissions={[permissions.caseStudies.read]}>
            <CorporateContentPage kind="case-studies" />
          </RequirePermission>
        ),
      },
      {
        path: "team-members",
        element: (
          <RequirePermission permissions={[permissions.teamMembers.read]}>
            <CorporateContentPage kind="team-members" />
          </RequirePermission>
        ),
      },
      {
        path: "faqs",
        element: (
          <RequirePermission permissions={[permissions.faqs.read]}>
            <CorporateContentPage kind="faqs" />
          </RequirePermission>
        ),
      },
      {
        path: "testimonials",
        element: (
          <RequirePermission permissions={[permissions.testimonials.read]}>
            <CorporateContentPage kind="testimonials" />
          </RequirePermission>
        ),
      },
      {
        path: "clients",
        element: (
          <RequirePermission permissions={[permissions.clients.read]}>
            <CorporateContentPage kind="clients" />
          </RequirePermission>
        ),
      },
      {
        path: "blog-posts",
        element: (
          <RequirePermission permissions={[permissions.blogPosts.read]}>
            <BlogManagementPage kind="blog-posts" />
          </RequirePermission>
        ),
      },
      {
        path: "blog-authors",
        element: (
          <RequirePermission permissions={[permissions.blogAuthors.read]}>
            <BlogManagementPage kind="blog-authors" />
          </RequirePermission>
        ),
      },
      {
        path: "blog-categories",
        element: (
          <RequirePermission permissions={[permissions.blogCategories.read]}>
            <BlogManagementPage kind="blog-categories" />
          </RequirePermission>
        ),
      },
      {
        path: "blog-tags",
        element: (
          <RequirePermission permissions={[permissions.blogTags.read]}>
            <BlogManagementPage kind="blog-tags" />
          </RequirePermission>
        ),
      },
      {
        path: "pages",
        element: (
          <RequirePermission permissions={[permissions.settings.read]}>
            <PagesPage />
          </RequirePermission>
        ),
      },
    ],
  },
]);
