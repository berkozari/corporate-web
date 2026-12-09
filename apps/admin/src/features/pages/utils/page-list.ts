import {
  pageListQuerySchema,
  type PageListQuery,
  type PageSummaryData,
} from "@corporate-web/contracts";
export type PageAction = "publish" | "unpublish" | "delete";
export function availablePageActions(status: PageSummaryData["status"]): readonly PageAction[] {
  switch (status) {
    case "DRAFT":
      return ["publish", "delete"];
    case "PUBLISHED":
      return ["unpublish"];
    default:
      return [];
  }
}
export function buildPageListQuery(
  page: number,
  search: string,
  status: PageListQuery["status"],
  sortBy: PageListQuery["sortBy"],
  sortOrder: PageListQuery["sortOrder"],
): PageListQuery {
  return pageListQuerySchema.parse({
    page,
    limit: 20,
    ...(search.trim() ? { search: search.trim() } : {}),
    ...(status ? { status } : {}),
    sortBy,
    sortOrder,
  });
}
