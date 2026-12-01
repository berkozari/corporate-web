import { describe, expect, it } from "vitest";

import { getLiveness } from "../../src/services/health.service.js";

describe("Health service", () => {
  it("returns application liveness information", () => {
    const result = getLiveness();

    expect(result.status).toBe("ok");
    expect(result.service).toBe("corporate-web-api");
    expect(result.version).toBe("v1");
    expect(result.uptime).toBeGreaterThanOrEqual(0);

    expect(Number.isNaN(Date.parse(result.timestamp))).toBe(false);
  });
});
