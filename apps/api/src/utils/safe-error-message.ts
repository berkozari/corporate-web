export function getSafeErrorMessage(statusCode: number, message: string): string {
  if (statusCode === 503) {
    return "Service temporarily unavailable";
  }

  if (statusCode >= 500) {
    return "Internal server error";
  }

  return message;
}
