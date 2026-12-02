import type { PaginationMeta, PaginationParams } from "@corporate-web/contracts";

export function getPaginationOffset(params: PaginationParams): number {
  return (params.page - 1) * params.limit;
}

export function createPaginationMeta(params: PaginationParams, total: number): PaginationMeta {
  const totalPages = Math.ceil(total / params.limit);

  return {
    page: params.page,
    limit: params.limit,
    total,
    totalPages,
    hasNextPage: params.page < totalPages,
    hasPreviousPage: params.page > 1 && total > 0,
  };
}
