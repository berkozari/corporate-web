import { SiteConfigurationPage } from "./SiteConfigurationPage";
import { LegalConsentEditor } from "@/features/site-configuration/components/LegalConsentEditor";
import { useAuthStore } from "@/features/auth/hooks/useAuthStore";
export function SiteConfigurationWithLegalPage() {
  const scope = useAuthStore((state) => state.session?.scopeId);
  const role = useAuthStore((state) => state.session?.user.role);
  if (!scope || role !== "ADMIN") return null;
  return (
    <div className="space-y-6">
      <SiteConfigurationPage />
      <LegalConsentEditor key={scope} scope={scope} />
    </div>
  );
}
