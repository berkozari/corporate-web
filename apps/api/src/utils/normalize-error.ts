import { ZodError } from "zod";

import { ERROR_CODES } from "../constants/error-codes.js";

import {
  SystemSettingConflictError,
  SystemSettingNotFoundError,
} from "../errors/system-setting.errors.js";

import { Prisma } from "../generated/prisma/client.js";

import { AppError } from "./app-error.js";

export function normalizeError(error: unknown): unknown {
  if (error instanceof AppError) {
    return error;
  }

  if (error instanceof SystemSettingNotFoundError) {
    return new AppError("System setting not found", 404, ERROR_CODES.SYSTEM_SETTING_NOT_FOUND);
  }

  if (error instanceof SystemSettingConflictError) {
    return new AppError(
      "A system setting with this key already exists",
      409,
      ERROR_CODES.SYSTEM_SETTING_CONFLICT,
    );
  }

  if (error instanceof ZodError) {
    return new AppError("Request validation failed", 400, ERROR_CODES.VALIDATION_ERROR);
  }

  if (error instanceof Prisma.PrismaClientKnownRequestError) {
    switch (error.code) {
      case "P2002":
        return new AppError("Resource already exists", 409, ERROR_CODES.RESOURCE_CONFLICT);

      case "P2003":
        return new AppError(
          "Operation violates a database constraint",
          409,
          ERROR_CODES.DATABASE_CONSTRAINT_VIOLATION,
        );

      case "P2025":
        return new AppError("Resource not found", 404, ERROR_CODES.RESOURCE_NOT_FOUND);

      case "P1001":
      case "P1002":
      case "P2024":
        return new AppError(
          "Database temporarily unavailable",
          503,
          ERROR_CODES.DATABASE_UNAVAILABLE,
        );
    }
  }

  return error;
}
