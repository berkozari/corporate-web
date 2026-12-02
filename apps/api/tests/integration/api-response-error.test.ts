import express from "express";
import request from "supertest";

import { describe, expect, it } from "vitest";
import { z } from "zod";

import {
  SystemSettingConflictError,
  SystemSettingNotFoundError,
} from "../../src/errors/system-setting.errors.js";

import { Prisma } from "../../src/generated/prisma/client.js";

import { errorMiddleware } from "../../src/middlewares/error.middleware.js";

import { AppError } from "../../src/utils/app-error.js";

import { sendCreated, sendNoContent, sendSuccess } from "../../src/utils/api-response.js";

function createTestApp() {
  const app = express();

  app.get("/success", (_req, res) => {
    sendSuccess(res, { key: "site.name" });
  });

  app.post("/created", (_req, res) => {
    sendCreated(res, { id: "123" });
  });

  app.delete("/deleted", (_req, res) => {
    sendNoContent(res);
  });

  app.get("/domain-not-found", () => {
    throw new SystemSettingNotFoundError();
  });

  app.get("/domain-conflict", () => {
    throw new SystemSettingConflictError();
  });

  app.get("/validation", () => {
    z.string().parse(123);
  });

  app.get("/prisma-conflict", () => {
    throw new Prisma.PrismaClientKnownRequestError("Sensitive database information", {
      code: "P2002",
      clientVersion: "7.10.1",
    });
  });

  app.get("/unavailable", () => {
    throw new AppError("Sensitive database connection information", 503, "DATABASE_UNAVAILABLE");
  });

  app.get("/unexpected", () => {
    throw new Error("Sensitive internal application information");
  });

  app.get("/app-error-500", () => {
    throw new AppError("Sensitive server information", 500, "INTERNAL_SERVER_ERROR");
  });

  app.use(errorMiddleware);

  return app;
}

describe("API response and error standards", () => {
  const app = createTestApp();

  it("returns a standardized success response", async () => {
    const response = await request(app).get("/success").expect(200);

    expect(response.body).toEqual({
      success: true,
      data: { key: "site.name" },
    });
  });

  it("returns a created response", async () => {
    const response = await request(app).post("/created").expect(201);

    expect(response.body).toEqual({
      success: true,
      data: { id: "123" },
    });
  });

  it("returns an empty no-content response", async () => {
    const response = await request(app).delete("/deleted").expect(204);

    expect(response.text).toBe("");
  });

  it.each([
    ["/domain-not-found", 404, "SYSTEM_SETTING_NOT_FOUND"],
    ["/domain-conflict", 409, "SYSTEM_SETTING_CONFLICT"],
    ["/validation", 400, "VALIDATION_ERROR"],
    ["/prisma-conflict", 409, "RESOURCE_CONFLICT"],
    ["/unavailable", 503, "DATABASE_UNAVAILABLE"],
    ["/unexpected", 500, "INTERNAL_SERVER_ERROR"],
    ["/app-error-500", 500, "INTERNAL_SERVER_ERROR"],
  ])("maps %s to HTTP %s", async (route, statusCode, code) => {
    const response = await request(app).get(route).expect(statusCode);

    expect(response.body).toMatchObject({
      success: false,
      error: {
        code,
        message: expect.any(String),
      },
    });

    expect(response.text).not.toContain("Sensitive");
    expect(response.body.error).not.toHaveProperty("stack");
    expect(response.body.error).not.toHaveProperty("meta");
  });
});
