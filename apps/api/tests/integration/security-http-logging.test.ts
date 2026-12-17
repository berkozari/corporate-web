import express from "express";
import pino from "pino";
import request from "supertest";
import { describe, expect, it } from "vitest";
import { createRequestLoggerMiddleware } from "../../src/middlewares/request-logger.middleware.js";

describe("HTTP logging privacy", () => {
  it("keeps request correlation while excluding paths, headers, bodies and error details", async () => {
    const lines: string[] = [];
    const capture = pino(
      { base: null },
      {
        write(line: string) {
          lines.push(line);
        },
      },
    );
    const app = express();
    app.use(createRequestLoggerMiddleware(capture));
    app.use(express.json());
    app.post("/private/:value", (_req, res) => {
      Object.assign(res, { err: new Error("fixture-private-error") });
      res.set("Set-Cookie", "fixture-private-response-cookie");
      res.status(500).json({ success: false });
    });

    const response = await request(app)
      .post("/private/fixture-private-path?token=fixture-private-query")
      .set("Authorization", "Bearer fixture-private-bearer")
      .set("Cookie", "secret=fixture-private-cookie")
      .send({ password: "fixture-private-body" })
      .expect(500);

    const output = lines.join("");
    expect(output).not.toContain("fixture-private-");
    expect(output).toContain(String(response.headers["x-request-id"]));
    expect(output).toContain('"method":"POST"');
    expect(output).toContain('"statusCode":500');
    expect(output).toContain('"type":"Error"');
    expect(output).not.toContain('"stack"');
  });
});
