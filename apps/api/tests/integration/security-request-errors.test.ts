import express from "express";
import request from "supertest";
import { describe, expect, it } from "vitest";
import { createApp } from "../../src/app.js";
import { errorMiddleware } from "../../src/middlewares/error.middleware.js";

describe("safe HTTP error boundaries", () => {
  const app = express();
  app.use(express.json({ inflate: false, limit: "1kb" }));
  app.post("/json", (_req, res) => res.sendStatus(204));
  app.get("/item/:id", (_req, res) => res.sendStatus(204));
  app.use(errorMiddleware);

  it.each([
    ["Content-Encoding", "fixture-private-encoding"],
    ["Content-Type", "application/json; charset=fixture-private-charset"],
  ])("rejects unsupported request %s without leaking input", async (header, value) => {
    const response = await request(app)
      .post("/json")
      .set("Content-Type", "application/json")
      .set(header, value)
      .send('{"secret":"fixture-private-body"}')
      .expect(415);
    expect(response.body.error.code).toBe("UNSUPPORTED_MEDIA_TYPE");
    expect(response.text).not.toContain("fixture-private-");
  });

  it("rejects malformed percent-encoded path parameters without echoing the path", async () => {
    const response = await request(app).get("/item/%ZZfixture-private-path").expect(400);
    expect(response.body.error.code).toBe("BAD_REQUEST");
    expect(response.text).not.toContain("fixture-private-path");
  });

  it("marks admin parser errors as non-cacheable before authentication", async () => {
    const response = await request(createApp())
      .post("/api/v1/admin/pages")
      .set("Content-Type", "application/json")
      .send('{"secret":"fixture-private-body",}')
      .expect(400);
    expect(response.headers["cache-control"]).toContain("no-store");
    expect(response.text).not.toContain("fixture-private-body");
  });
});
