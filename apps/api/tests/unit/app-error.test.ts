import { describe, expect, it } from "vitest";

import { AppError } from "../../src/utils/app-error.js";

describe("AppError", () => {
  it("creates a custom application error", () => {
    const error = new AppError("Resource not found", 404, "RESOURCE_NOT_FOUND");

    expect(error).toBeInstanceOf(Error);
    expect(error.name).toBe("AppError");
    expect(error.message).toBe("Resource not found");
    expect(error.statusCode).toBe(404);
    expect(error.code).toBe("RESOURCE_NOT_FOUND");
  });
});
