import {
  corporateEditorialBatchSchema,
  corporateEditorialBatchResponseSchema,
  corporateEditorialKindSchema,
  type CorporateEditorialKind,
} from "@corporate-web/contracts";
import { authenticatedRequest } from "@/services/api/authenticated-api";
export function saveEditorialBatch(kind: CorporateEditorialKind, input: unknown) {
  const safeKind = corporateEditorialKindSchema.parse(kind);
  return authenticatedRequest(
    `/admin/${safeKind}/editorial-batch`,
    corporateEditorialBatchResponseSchema,
    { method: "PATCH", data: corporateEditorialBatchSchema.parse(input) },
  );
}
