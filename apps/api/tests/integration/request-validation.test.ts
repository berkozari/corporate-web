import express from "express";
import request from "supertest";

import { describe, expect, it } from "vitest";
import { z } from "zod";

import { errorMiddleware } from "../../src/middlewares/error.middleware.js";

import { validateRequest } from "../../src/middlewares/validate-request.middleware.js";

import { paginationQuerySchema } from "../../src/schemas/pagination.schema.js";

import { createPaginationMeta } from "../../src/utils/pagination.js";

import { sendPaginated, sendSuccess } from "../../src/utils/api-response.js";

const app = express();

app.use(express.json());

app.get(
  "/items",
  validateRequest({
    query: paginationQuerySchema,
  }),
  (_req, res) => {
    const query = paginationQuerySchema.parse(res.locals.validated.query);

    sendPaginated(res, {
      items: [],
      pagination: createPaginationMeta(query, 0),
    });
  },
);

app.post(
  "/items/:id",
  validateRequest({
    params: z.strictObject({
      id: z.uuid(),
    }),
    body: z.strictObject({
      name: z.string().trim().min(1),
      enabled: z.boolean(),
    }),
  }),
  (_req, res) => {
    sendSuccess(res, res.locals.validated);
  },
);

app.use(errorMiddleware);

const validId = "23ae75d4-7b67-4bc2-9df0-e027429946aa";

describe("request validation middleware", () => {
  it("returns default pagination metadata", async () => {
    const response = await request(app).get("/items").expect(200);

    expect(response.body).toEqual({
      success: true,
      data: [],
      meta: {
        pagination: {
          page: 1,
          limit: 20,
          total: 0,
          totalPages: 0,
          hasNextPage: false,
          hasPreviousPage: false,
        },
      },
    });
  });

  it("parses valid pagination query parameters", async () => {
    const response = await request(app).get("/items?page=2&limit=5").expect(200);

    expect(response.body.meta.pagination).toMatchObject({
      page: 2,
      limit: 5,
    });
  });

  it("returns field-level validation errors", async () => {
    const response = await request(app).get("/items?limit=101").expect(400);

    expect(response.body.error).toMatchObject({
      code: "VALIDATION_ERROR",
      details: expect.arrayContaining([
        expect.objectContaining({
          path: ["query", "limit"],
        }),
      ]),
    });
  });

  it("rejects repeated query parameters", async () => {
    await request(app).get("/items?page=1&page=2").expect(400);
  });

  it("rejects unknown query parameters", async () => {
    await request(app).get("/items?unknown=true").expect(400);
  });

  it("validates body and route parameters", async () => {
    const response = await request(app)
      .post(`/items/${validId}`)
      .send({
        name: "  Example  ",
        enabled: false,
      })
      .expect(200);

    expect(response.body.data).toEqual({
      params: {
        id: validId,
      },
      body: {
        name: "Example",
        enabled: false,
      },
    });
  });

  it("rejects invalid UUID parameters", async () => {
    const response = await request(app)
      .post("/items/invalid")
      .send({
        name: "Example",
        enabled: true,
      })
      .expect(400);

    expect(response.body.error.details).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          path: ["params", "id"],
        }),
      ]),
    );
  });

  it("rejects unknown body fields", async () => {
    await request(app)
      .post(`/items/${validId}`)
      .send({
        name: "Example",
        enabled: true,
        isAdmin: true,
      })
      .expect(400);
  });

  it("collects errors from multiple request parts", async () => {
    const response = await request(app)
      .post("/items/invalid")
      .send({
        name: "",
        enabled: "yes",
      })
      .expect(400);

    const paths = response.body.error.details.map((issue: { path: string[] }) =>
      issue.path.join("."),
    );

    expect(paths).toEqual(expect.arrayContaining(["params.id", "body.name", "body.enabled"]));
  });

  it("does not expose raw invalid values", async () => {
    const response = await request(app).get("/items?page=SensitiveSecret123").expect(400);

    expect(response.text).not.toContain("SensitiveSecret123");
  });
});
