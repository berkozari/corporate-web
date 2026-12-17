import { fileURLToPath, URL } from "node:url";

import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./src", import.meta.url)),
    },
  },
  server: {
    host: "127.0.0.1",
    port: 5173,
    proxy: {
      "/api/v1": {
        target: "http://127.0.0.1:4000",
        changeOrigin: false,
      },
    },
    strictPort: true,
  },
  preview: {
    host: "127.0.0.1",
    port: 4173,
    proxy: {
      "/api/v1": {
        target: "http://127.0.0.1:4000",
        changeOrigin: false,
      },
    },
    strictPort: true,
  },
  test: {
    coverage: {
      provider: "v8",
      reporter: ["text", "html", "json-summary"],
      include: ["src/**/*.{ts,tsx}"],
      exclude: ["src/**/*.d.ts"],
      reportsDirectory: "coverage",
    },
  },
  build: {
    sourcemap: false,
  },
});
