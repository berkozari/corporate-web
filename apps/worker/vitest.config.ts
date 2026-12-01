import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    environment: "node",

    include: ["tests/unit/**/*.test.ts"],

    clearMocks: true,
    restoreMocks: true,

    env: {
      NODE_ENV: "test",
      LOG_LEVEL: "silent",
    },
  },
});
