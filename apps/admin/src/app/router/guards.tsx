import type { PropsWithChildren } from "react";
import { Navigate } from "react-router-dom";

import { useAuthStore } from "@/features/auth/hooks/useAuthStore";
import { SessionRecovery } from "@/features/auth/components/SessionRecovery";
import { hasPermissions, type Permission } from "@/features/auth/utils/permissions";
import { ForbiddenPage } from "@/pages/error/ForbiddenPage";

function SessionLoading() {
  return (
    <main role="status" className="flex min-h-screen items-center justify-center">
      <p className="text-sm text-muted-foreground">Checking your session...</p>
    </main>
  );
}

export function RequireAuth({ children }: PropsWithChildren) {
  const status = useAuthStore((state) => state.status);
  const hasSession = useAuthStore((state) => state.session !== null);

  if (status === "idle" || status === "pending") {
    return <SessionLoading />;
  }

  if (status === "unavailable") {
    return <SessionRecovery />;
  }

  if (status !== "authenticated" || !hasSession) {
    return <Navigate to="/login" replace />;
  }

  return <>{children}</>;
}

export function GuestOnly({ children }: PropsWithChildren) {
  const status = useAuthStore((state) => state.status);
  const hasSession = useAuthStore((state) => state.session !== null);

  if (status === "idle") {
    return <SessionLoading />;
  }

  if (status === "authenticated" && hasSession) {
    return <Navigate to="/" replace />;
  }

  return <>{children}</>;
}

interface RequirePermissionProps extends PropsWithChildren {
  permissions: readonly Permission[];
}

export function RequirePermission({ children, permissions }: RequirePermissionProps) {
  const role = useAuthStore((state) => state.session?.user.role);

  return (
    <RequireAuth>{hasPermissions(role, permissions) ? children : <ForbiddenPage />}</RequireAuth>
  );
}
