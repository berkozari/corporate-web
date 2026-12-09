import { pageIdParamsSchema, publicationReadinessResponseSchema } from "@corporate-web/contracts";
import { authenticatedRequest } from "@/services/api/authenticated-api";
import { pageKeys } from "./pages.api";

export function publicationReadinessKey(scope: string, pageId: string | null) {
  return [...pageKeys.root(scope), "publication-readiness", pageId] as const;
}

export function getPublicationReadiness(pageId: string, signal: AbortSignal) {
  const { id } = pageIdParamsSchema.parse({ id: pageId });

  return authenticatedRequest(
    `/admin/pages/${id}/publication-readiness`,
    publicationReadinessResponseSchema,
    { signal },
  );
}
