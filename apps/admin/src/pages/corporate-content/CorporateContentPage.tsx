import { ContentLibrary } from "@/features/corporate-content/components/ContentLibrary";
import type { ContentKind } from "@/features/corporate-content/services/content.api";
import { useAuthStore } from "@/features/auth/hooks/useAuthStore";

export function CorporateContentPage({ kind }: { kind: ContentKind }) {
  const scope = useAuthStore((state) => state.session?.scopeId);
  const role = useAuthStore((state) => state.session?.user.role);
  return scope && role === "ADMIN" ? (
    <ContentLibrary key={`${scope}:${kind}`} scope={scope} kind={kind} />
  ) : null;
}
