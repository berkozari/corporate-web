import axios from "axios";
import { z } from "zod";
import { apiErrorResponseSchema } from "@corporate-web/contracts";

export type ApiErrorKind =
  "http" | "network" | "timeout" | "cancelled" | "invalid-response" | "unexpected";
interface ApiErrorOptions {
  kind: ApiErrorKind;
  code: string;
  message: string;
  status?: number | null;
  requestId?: string | null;
}
export class ApiError extends Error {
  readonly kind: ApiErrorKind;
  readonly code: string;
  readonly status: number | null;
  readonly requestId: string | null;
  constructor(options: ApiErrorOptions) {
    super(options.message);
    this.name = "ApiError";
    this.kind = options.kind;
    this.code = options.code;
    this.status = options.status ?? null;
    this.requestId = options.requestId ?? null;
  }
}
const requestIdSchema = z.uuid();
const errorEnvelopeSchema = z.object({
  success: z.literal(false),
  error: z.object({
    code: z.string().regex(/^[A-Z][A-Z0-9_]{0,79}$/),
    message: z.string().min(1),
    requestId: requestIdSchema,
  }),
});
export function parseRequestId(value: unknown): string | null {
  const result = requestIdSchema.safeParse(value);
  return result.success ? result.data : null;
}
function getHttpMessage(status: number): string {
  switch (status) {
    case 400:
    case 422:
      return "Please check the submitted information.";
    case 401:
      return "Authentication failed or the session has expired.";
    case 403:
      return "You do not have permission to perform this action.";
    case 404:
      return "The requested resource was not found.";
    case 409:
      return "The request conflicts with existing information.";
    case 429:
      return "Too many requests. Please try again later.";
    case 503:
      return "The service is temporarily unavailable.";
    default:
      return status >= 500
        ? "An unexpected server error occurred."
        : "The request could not be completed.";
  }
}
export function normalizeApiError(error: unknown): ApiError {
  if (error instanceof ApiError) return error;
  if (axios.isCancel(error))
    return new ApiError({
      kind: "cancelled",
      code: "REQUEST_CANCELLED",
      message: "The request was cancelled.",
    });
  if (!axios.isAxiosError(error))
    return new ApiError({
      kind: "unexpected",
      code: "UNEXPECTED_ERROR",
      message: "An unexpected error occurred.",
    });
  if (error.code === "ECONNABORTED" || error.code === "ETIMEDOUT")
    return new ApiError({
      kind: "timeout",
      code: "REQUEST_TIMEOUT",
      message: "The request timed out.",
    });
  if (!error.response)
    return new ApiError({
      kind: "network",
      code: "NETWORK_ERROR",
      message: "Unable to connect to the API.",
    });
  const { status, data, headers } = error.response;
  const envelope = errorEnvelopeSchema.safeParse(data);
  const parsed = envelope.success ? apiErrorResponseSchema.safeParse(envelope.data) : null;
  return new ApiError({
    kind: "http",
    status,
    code: parsed?.success ? parsed.data.error.code : "HTTP_" + status,
    requestId:
      (parsed?.success ? parsed.data.error.requestId : null) ??
      parseRequestId(headers["x-request-id"]),
    message: getHttpMessage(status),
  });
}
