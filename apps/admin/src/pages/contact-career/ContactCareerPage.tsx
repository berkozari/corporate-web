import { useAuthStore } from "@/features/auth/hooks/useAuthStore";
import { ManagementLibrary } from "@/features/contact-career/components/ManagementLibrary";
import type { ManagementKind } from "@/features/contact-career/services/contact-career.api";
export function ContactCareerPage({ kind }: { kind: ManagementKind }) {
  const scope = useAuthStore((state) => state.session?.scopeId);
  const role = useAuthStore((state) => state.session?.user.role);
  return scope && role === "ADMIN" ? (
    <ManagementLibrary key={`${scope}:${kind}`} scope={scope} kind={kind} />
  ) : null;
}
