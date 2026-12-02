import { describe, expect, it } from "vitest";
import { z } from "zod";

import {
  SystemSettingConflictError,
  SystemSettingNotFoundError,
} from "../../src/errors/system-setting.errors.js";

import { Prisma } from "../../src/generated/prisma/client.js";

import { AppError } from "../../src/utils/app-error.js";

import { normalizeError } from "../../src/utils/normalize-error.js";

function createPrismaError(code: string) {
  return new Prisma.PrismaClientKnownRequestError("Sensitive internal database error", {
    code,
    clientVersion: "7.10.1",
    meta: {
      target: ["internal_database_column"],
    },
  });
}

describe("error normalization", () => {
  it("preserves existing application errors", () => {
    const error = new AppError("Not found", 404, "NOT_FOUND");

    expect(normalizeError(error)).toBe(error);
  });

  it("maps system setting not-found errors", () => {
    const result = normalizeError(new SystemSettingNotFoundError());

    expect(result).toBeInstanceOf(AppError);

    expect(result).toMatchObject({
      statusCode: 404,
      code: "SYSTEM_SETTING_NOT_FOUND",
      message: "System setting not found",
    });
  });

  it("maps system setting conflicts", () => {
    const result = normalizeError(new SystemSettingConflictError());

    expect(result).toMatchObject({
      statusCode: 409,
      code: "SYSTEM_SETTING_CONFLICT",
    });
  });

  it("maps Zod validation errors", () => {
    const parsed = z.string().safeParse(123);

    if (parsed.success) {
      throw new Error("Expected validation failure");
    }

    expect(normalizeError(parsed.error)).toMatchObject({
      statusCode: 400,
      code: "VALIDATION_ERROR",
      message: "Request validation failed",
    });
  });

  it.each([
    ["P2002", 409, "RESOURCE_CONFLICT"],
    ["P2003", 409, "DATABASE_CONSTRAINT_VIOLATION"],
    ["P2025", 404, "RESOURCE_NOT_FOUND"],
    ["P1001", 503, "DATABASE_UNAVAILABLE"],
    ["P1002", 503, "DATABASE_UNAVAILABLE"],
    ["P2024", 503, "DATABASE_UNAVAILABLE"],
  ])("maps Prisma %s to HTTP %s", (code, statusCode, errorCode) => {
    expect(normalizeError(createPrismaError(code))).toMatchObject({
      statusCode,
      code: errorCode,
    });
  });

  it("does not expose original Prisma messages", () => {
    const result = normalizeError(createPrismaError("P2002"));

    expect(result).toMatchObject({
      message: "Resource already exists",
    });

    expect(result).not.toHaveProperty("meta");
  });

  it("preserves unsupported Prisma errors for the global handler", () => {
    const error = createPrismaError("P9999");

    expect(normalizeError(error)).toBe(error);
  });

  it("preserves unexpected errors for the global handler", () => {
    const error = new Error("Unexpected failure");

    expect(normalizeError(error)).toBe(error);
  });

  it("handles non-Error thrown values", () => {
    expect(normalizeError("unexpected")).toBe("unexpected");
  });
});
