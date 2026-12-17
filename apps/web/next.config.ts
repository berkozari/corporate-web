import path from "node:path";
import type { NextConfig } from "next";
import createNextIntlPlugin from "next-intl/plugin";
import { publicSecurityHeaders } from "./src/security/response-headers";

const workspaceRoot = path.resolve(__dirname, "../..");

const nextConfig: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  output: "standalone",

  async headers() {
    return [{ source: "/:path*", headers: publicSecurityHeaders }];
  },

  turbopack: {
    root: workspaceRoot,
  },

  outputFileTracingRoot: workspaceRoot,
};

const withNextIntl = createNextIntlPlugin("./src/i18n/request.ts");

export default withNextIntl(nextConfig);
