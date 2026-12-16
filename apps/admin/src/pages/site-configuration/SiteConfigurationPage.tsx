import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useAuthStore } from "@/features/auth/hooks/useAuthStore";
import { Button } from "@/components/ui/button";
import { getSiteConfiguration } from "@/features/site-configuration/services/site-configuration.api";
import { SiteConfigurationEditor } from "@/features/site-configuration/components/SiteConfigurationEditor";
function SiteConfigurationData({ scope }: { scope: string }) {
  const [revision, setRevision] = useState(0);
  const query = useQuery({
    queryKey: ["session", scope, "site-configuration", revision],
    queryFn: ({ signal }) => getSiteConfiguration(signal),
    retry: false,
    gcTime: 0,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });
  const reload = () => setRevision((v) => v + 1);
  if (query.isPending) return <p role="status">Loading configuration...</p>;
  if (query.isError)
    return (
      <div>
        <p role="alert">Unable to load configuration.</p>
        <Button onClick={reload}>Retry</Button>
      </div>
    );
  return (
    <SiteConfigurationEditor key={revision} initial={query.data} scope={scope} onReload={reload} />
  );
}
export function SiteConfigurationPage() {
  const scope = useAuthStore((s) => s.session?.scopeId);
  const role = useAuthStore((s) => s.session?.user.role);
  return scope && role === "ADMIN" ? <SiteConfigurationData key={scope} scope={scope} /> : null;
}
