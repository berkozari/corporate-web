import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    environment: "node",

    include: ["tests/unit/**/*.test.ts"],

    clearMocks: true,
    restoreMocks: true,
    coverage: {
      provider: "v8",
      reporter: ["text", "html", "json-summary"],
      include: ["src/**/*.{ts,tsx}"],
      exclude: ["src/**/*.d.ts", "src/generated/**"],
      reportsDirectory: "coverage",
    },

    env: {
      NODE_ENV: "test",
      LOG_LEVEL: "silent",
    },
  },
});
