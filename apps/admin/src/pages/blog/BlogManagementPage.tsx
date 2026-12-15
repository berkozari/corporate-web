import { useAuthStore } from "@/features/auth/hooks/useAuthStore";
import { BlogLibrary } from "@/features/blog/components/BlogLibrary";
import type { BlogKind } from "@/features/blog/services/blog.api";
export function BlogManagementPage({ kind }: { kind: BlogKind }) {
  const scope = useAuthStore((state) => state.session?.scopeId);
  const role = useAuthStore((state) => state.session?.user.role);
  return scope && role === "ADMIN" ? (
    <BlogLibrary key={`${scope}:${kind}`} scope={scope} kind={kind} />
  ) : null;
}
