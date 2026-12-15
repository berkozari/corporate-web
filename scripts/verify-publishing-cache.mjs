import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const read = (file) => readFileSync(new URL(`../${file}`, import.meta.url), "utf8");
const fetcher = read("apps/web/src/features/pages/services/public-pages.api.ts");
const route = read("apps/web/src/app/[locale]/[slug]/page.tsx");
const preview = read("apps/web/src/app/api/draft-preview/route.ts");
assert.match(fetcher, /cache\s*:\s*["']no-store["']/);
assert.match(route, /export\s+const\s+dynamic\s*=\s*["']force-dynamic["']/);
assert.match(preview, /cache\s*:\s*["']no-store["']/);
assert.match(preview, /["']Cache-Control["']\s*:\s*["'][^"']*no-store/);
console.log(
  "[PUBLISHING_CACHE] PASS: public dynamic fetch and private preview no-store policy (static)",
);
