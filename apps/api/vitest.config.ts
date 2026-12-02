import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    environment: "node",

    include: ["tests/unit/**/*.test.ts", "tests/integration/**/*.test.ts"],

    clearMocks: true,

    restoreMocks: true,

    env: {
      REDIS_URL: "redis://127.0.0.1:6382",
      NODE_ENV: "test",
      LOG_LEVEL: "silent",
    },

    coverage: {
      provider: "v8",

      reporter: ["text", "html", "json-summary"],

      include: ["src/**/*.ts"],

      exclude: ["src/index.ts", "src/types/**", "src/constants/**"],
    },
  },
});
