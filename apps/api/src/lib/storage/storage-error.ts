export type StorageErrorCode =
  | "STORAGE_NOT_FOUND"
  | "STORAGE_FORBIDDEN"
  | "STORAGE_CONFLICT"
  | "STORAGE_UNAVAILABLE"
  | "STORAGE_FAILURE"
  | "STORAGE_INVALID_INPUT";

export class StorageError extends Error {
  constructor(public readonly code: StorageErrorCode) {
    super(code);
    this.name = "StorageError";
  }
}

export function normalizeStorageError(error: unknown): StorageError {
  if (error instanceof StorageError) return error;
  if (typeof error !== "object" || error === null) return new StorageError("STORAGE_FAILURE");
  const value = error as { name?: string; $metadata?: { httpStatusCode?: number } };
  const status = value.$metadata?.httpStatusCode;
  if (status === 403 || status === 401 || value.name === "AccessDenied")
    return new StorageError("STORAGE_FORBIDDEN");
  if (
    status === 404 ||
    value.name === "NoSuchKey" ||
    value.name === "NoSuchBucket" ||
    value.name === "NotFound"
  )
    return new StorageError("STORAGE_NOT_FOUND");
  if (status === 409 || status === 412) return new StorageError("STORAGE_CONFLICT");
  if (
    status === 429 ||
    (status !== undefined && status >= 500) ||
    value.name === "AbortError" ||
    value.name === "TimeoutError" ||
    status === undefined
  )
    return new StorageError("STORAGE_UNAVAILABLE");
  return new StorageError("STORAGE_FAILURE");
}
