import type { Response } from "express";

import { describe, expect, it, vi } from "vitest";

import {
  sendCreated,
  sendNoContent,
  sendSuccess,
  successResponse,
} from "../../src/utils/api-response.js";

function createResponseMock() {
  const status = vi.fn().mockReturnThis();
  const json = vi.fn().mockReturnThis();
  const end = vi.fn().mockReturnThis();

  const response = {
    status,
    json,
    end,
  } as unknown as Response;

  return { response, status, json, end };
}

describe("API response helpers", () => {
  it("creates a standardized success response", () => {
    expect(successResponse({ id: "123" })).toEqual({
      success: true,
      data: { id: "123" },
    });
  });

  it.each([false, 0, "", null])("preserves data value: %s", (value) => {
    expect(successResponse(value)).toEqual({
      success: true,
      data: value,
    });
  });

  it("supports array data", () => {
    expect(successResponse([])).toEqual({
      success: true,
      data: [],
    });
  });

  it("sends status 200 by default", () => {
    const mock = createResponseMock();

    sendSuccess(mock.response, { id: "123" });

    expect(mock.status).toHaveBeenCalledWith(200);

    expect(mock.json).toHaveBeenCalledWith({
      success: true,
      data: { id: "123" },
    });
  });

  it("sends status 201 for created resources", () => {
    const mock = createResponseMock();

    sendCreated(mock.response, { id: "123" });

    expect(mock.status).toHaveBeenCalledWith(201);

    expect(mock.json).toHaveBeenCalledWith({
      success: true,
      data: { id: "123" },
    });
  });

  it("supports status 202", () => {
    const mock = createResponseMock();

    sendSuccess(mock.response, { accepted: true }, 202);

    expect(mock.status).toHaveBeenCalledWith(202);
  });

  it("sends status 204 without a response body", () => {
    const mock = createResponseMock();

    sendNoContent(mock.response);

    expect(mock.status).toHaveBeenCalledWith(204);
    expect(mock.end).toHaveBeenCalledOnce();
    expect(mock.json).not.toHaveBeenCalled();
  });
});
