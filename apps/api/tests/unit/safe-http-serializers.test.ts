import { describe, expect, it } from "vitest";

import { safeHttpSerializers } from "../../src/lib/safe-http-serializers.js";

describe("safe HTTP serializers", () => {
  it("retains safe request metadata only", () => {
    const request = {
      id: "request-123",
      method: "POST",
      url: "/login?token=SensitiveToken",
      headers: {
        authorization: "Bearer SensitiveToken",
        cookie: "SensitiveCookie",
      },
      body: {
        password: "SensitivePassword",
      },
    };

    expect(safeHttpSerializers.req(request)).toEqual({
      id: "request-123",
      method: "POST",
    });
  });

  it("removes response headers", () => {
    const response = {
      statusCode: 200,
      headers: {
        "set-cookie": "SensitiveCookie",
      },
    };

    expect(safeHttpSerializers.res(response)).toEqual({
      statusCode: 200,
    });
  });

  it("uses a generic error representation", () => {
    expect(safeHttpSerializers.err()).toEqual({
      type: "Error",
    });
  });
});
