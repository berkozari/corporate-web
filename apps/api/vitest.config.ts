import { randomBytes } from "node:crypto";
import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    environment: "node",

    include: ["tests/unit/**/*.test.ts", "tests/integration/**/*.test.ts"],

    clearMocks: true,

    restoreMocks: true,

    env: {
      AUTH_JWT_SECRET: randomBytes(32).toString("hex"),
      AUTH_CSRF_SECRET: randomBytes(32).toString("hex"),
      REDIS_URL: "redis://127.0.0.1:6382",
      NODE_ENV: "test",
      LOG_LEVEL: "silent",
    },

    coverage: {
      provider: "v8",

      reporter: ["text", "html", "json-summary"],

      include: ["src/**/*.ts"],

      exclude: ["src/generated/**", "src/**/*.d.ts"],

      reportsDirectory: "coverage",
    },
  },
});
