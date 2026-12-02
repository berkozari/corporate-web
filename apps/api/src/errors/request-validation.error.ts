import type { ValidationIssue } from "@corporate-web/contracts";

import { AppError } from "../utils/app-error.js";

export class RequestValidationError extends AppError {
  constructor(public readonly details: ValidationIssue[]) {
    super("Request validation failed", 400, "VALIDATION_ERROR");

    this.name = "RequestValidationError";
  }
}
