import path from "node:path";
import type { NextConfig } from "next";

const workspaceRoot = path.resolve(__dirname, "../..");

const nextConfig: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  output: "standalone",

  turbopack: {
    root: workspaceRoot,
  },

  outputFileTracingRoot: workspaceRoot,
};

export default nextConfig;
