// Static-compatible baseline. This is intentionally not a script execution CSP.
export const publicSecurityHeaders = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  {
    key: "Content-Security-Policy",
    value: "base-uri 'self'; object-src 'none'; frame-ancestors 'none'",
  },
  { key: "X-DNS-Prefetch-Control", value: "off" },
];
