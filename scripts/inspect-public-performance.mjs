import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export function summarize(report) {
  assert.ok(report?.categories && report?.audits, "Expected a Lighthouse JSON report (LHR)");
  const { categories, audits } = report;
  const metric = (key) =>
    Number.isFinite(audits[key]?.numericValue) ? audits[key].numericValue : null;
  const safePath = (value) => {
    try {
      const url = new URL(value);
      return `${url.protocol}//${url.host}${url.pathname}`;
    } catch {
      return String(value ?? "unknown").split(/[?#]/, 1)[0];
    }
  };
  const network = (audits["network-requests"]?.details?.items ?? []).map((item) => ({
    url: safePath(item.url),
    type: item.resourceType ?? "Other",
    bytes: item.transferSize ?? 0,
    status: item.statusCode ?? null,
  }));
  const developmentHints = network.filter(({ url }) =>
    /(?:webpack-hmr|react-refresh|next-devtools|react-dom-client\.development|hot-update|\/__nextjs)/i.test(
      url,
    ),
  );
  const totals = Object.create(null);
  for (const { type, bytes } of network) totals[type] = (totals[type] ?? 0) + bytes;
  const opportunities = [
    "unused-javascript",
    "unused-css-rules",
    "render-blocking-resources",
    "render-blocking-insight",
    "unminified-css",
    "unminified-javascript",
    "legacy-javascript",
    "legacy-javascript-insight",
    "long-tasks",
    "bf-cache",
  ];
  return {
    url: safePath(report.finalDisplayedUrl ?? report.finalUrl ?? report.requestedUrl),
    formFactor: report.configSettings?.formFactor ?? "unknown",
    lighthouseVersion: report.lighthouseVersion ?? "unknown",
    scores: Object.fromEntries(
      ["performance", "accessibility", "best-practices", "seo"].map((key) => [
        key,
        Number.isFinite(categories[key]?.score) ? Math.round(categories[key].score * 100) : null,
      ]),
    ),
    metrics: {
      fcpMs: metric("first-contentful-paint"),
      lcpMs: metric("largest-contentful-paint"),
      tbtMs: metric("total-blocking-time"),
      cls: metric("cumulative-layout-shift"),
      speedIndexMs: metric("speed-index"),
      totalBytes: metric("total-byte-weight"),
    },
    networkBytesByType: totals,
    largestRequests: [...network].sort((a, b) => b.bytes - a.bytes).slice(0, 12),
    developmentHints,
    indexingAudit: audits["is-crawlable"]?.score ?? null,
    opportunities: opportunities
      .filter((key) => audits[key])
      .map((key) => ({
        id: key,
        display: audits[key].displayValue ?? null,
        resources: (audits[key].details?.items ?? [])
          .filter((item) => item.url)
          .map((item) => ({
            url: safePath(item.url),
            wastedBytes: item.wastedBytes ?? null,
            wastedMs: item.wastedMs ?? null,
          }))
          .slice(0, 12),
      })),
  };
}

export function compare(before, after) {
  assert.equal(before.url, after.url, "Compare reports for the same URL");
  assert.equal(before.formFactor, after.formFactor, "Compare identical device modes");
  assert.equal(
    before.lighthouseVersion,
    after.lighthouseVersion,
    "Compare identical Lighthouse versions",
  );
  assert.equal(before.indexingAudit, after.indexingAudit, "Compare with the same indexing policy");
  const delta = (a, b) =>
    Object.fromEntries(
      Object.keys(a).map((key) => [
        key,
        a[key] === null || b[key] === null ? null : Math.round((b[key] - a[key]) * 1000) / 1000,
      ]),
    );
  return {
    scores: delta(before.scores, after.scores),
    metrics: delta(before.metrics, after.metrics),
  };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  assert.ok(
    args.length === 1 || args.length === 2,
    "Usage: node scripts/inspect-public-performance.mjs report.json [after.json]",
  );
  const reports = args.map((file) => summarize(JSON.parse(fs.readFileSync(file, "utf8"))));
  console.log(
    JSON.stringify(
      reports.length === 1
        ? reports[0]
        : { before: reports[0], after: reports[1], delta: compare(...reports) },
      null,
      2,
    ),
  );
  if (reports.some((report) => report.developmentHints.length))
    console.error(
      "[PUBLIC_PERF] WARNING: development resource hints detected; verify production runtime.",
    );
}
