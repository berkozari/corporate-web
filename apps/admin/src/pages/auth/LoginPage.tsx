import { Navigate } from "react-router-dom";
import { Building2 } from "lucide-react";

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { LoginForm } from "@/features/auth/components/LoginForm";
import { useAuthStore } from "@/features/auth/hooks/useAuthStore";

export function LoginPage() {
  const status = useAuthStore((state) => state.status);

  if (status === "authenticated") {
    return <Navigate to="/" replace />;
  }

  return (
    <main className="flex min-h-screen flex-col items-center justify-center gap-6 bg-muted/40 p-6">
      <div className="flex items-center gap-3 font-semibold">
        <div className="flex size-9 items-center justify-center rounded-lg bg-primary text-primary-foreground">
          <Building2 className="size-5" aria-hidden="true" />
        </div>
        Corporate Web
      </div>

      <Card className="w-full max-w-sm">
        <CardHeader className="text-center">
          <CardTitle className="text-2xl">Welcome back</CardTitle>
          <CardDescription>Sign in to your administration account.</CardDescription>
        </CardHeader>

        <CardContent className="space-y-6">
          <LoginForm />

          <p className="text-center text-xs text-muted-foreground">Authorized personnel only</p>
        </CardContent>
      </Card>

      <p className="text-xs text-muted-foreground">Corporate Web · Administration</p>
    </main>
  );
}
