import type { Response } from "express";

import type { PaginatedResponse, PaginatedResult } from "@corporate-web/contracts";

export interface SuccessResponse<T> {
  success: true;
  data: T;
}

export function successResponse<T>(data: T): SuccessResponse<T> {
  return {
    success: true,
    data,
  };
}

export function sendSuccess<T>(
  response: Response,
  data: T,
  statusCode: 200 | 201 | 202 = 200,
): void {
  response.status(statusCode).json(successResponse(data));
}

export function sendCreated<T>(response: Response, data: T): void {
  sendSuccess(response, data, 201);
}

export function sendNoContent(response: Response): void {
  response.status(204).end();
}

export function sendPaginated<T>(response: Response, result: PaginatedResult<T>): void {
  const body: PaginatedResponse<T> = {
    success: true,
    data: result.items,
    meta: {
      pagination: result.pagination,
    },
  };

  response.status(200).json(body);
}
