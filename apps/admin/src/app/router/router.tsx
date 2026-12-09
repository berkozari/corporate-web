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
