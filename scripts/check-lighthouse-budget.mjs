import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { summarize } from "./inspect-public-performance.mjs";

const modes = ["public-indexing", "public-noindex", "admin"];

export function checkReport(report, mode) {
  assert.ok(modes.includes(mode));
  const summary = summarize(report);
  const requested = new URL(report.requestedUrl);
  const final = new URL(report.finalDisplayedUrl ?? report.finalUrl);
  assert.ok(["localhost", "127.0.0.1", "[::1]"].includes(requested.hostname));
  assert.equal(requested.protocol, "http:");
  assert.ok(!requested.username && !requested.password && !requested.search && !requested.hash);
  assert.equal(final.href, requested.href, "Unexpected redirect; inspect the actual audited route");
  assert.ok(["desktop", "mobile"].includes(summary.formFactor));
  assert.ok(!report.runtimeError, "Lighthouse runtime error");
  const failures = [];
  const require = (condition, label) => {
    if (!condition) failures.push(label);
  };
  const minimum = { performance: 90, accessibility: 95, "best-practices": 95 };
  if (mode === "public-indexing") minimum.seo = 95;
  for (const [key, score] of Object.entries(minimum)) {
    require(Number.isFinite(report.categories[key]?.score) &&
      report.categories[key].score >= score / 100, `${key} >= ${score}`);
  }
  const { lcpMs, cls } = summary.metrics;
  require(Number.isFinite(lcpMs) && lcpMs >= 0 && lcpMs <= 2500, "LCP <= 2500 ms");
  require(Number.isFinite(cls) && cls >= 0 && cls <= 0.1, "CLS <= 0.1");
  require(summary.developmentHints.length === 0, "No development assets");
  const network = report.audits["network-requests"]?.details?.items;
  require(Array.isArray(network), "Network request evidence available");
  require(!network?.some(({ url }) =>
    /^(?:chrome|moz|edge)-extension:/i.test(url),
  ), "No extension requests");
  if (mode === "public-indexing") require(summary.indexingAudit === 1, "Indexing enabled");
  if (mode === "public-noindex")
    require(summary.indexingAudit === 0, "Intentional noindex verified");
  return {
    route: final.pathname,
    mode,
    device: summary.formFactor,
    lighthouseVersion: summary.lighthouseVersion,
    scores: summary.scores,
    metrics: summary.metrics,
    seoBudgetApplied: mode === "public-indexing",
    failures,
    pass: failures.length === 0,
  };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const [mode, ...files] = process.argv.slice(2);
    assert.ok(modes.includes(mode) && files.length > 0, "Provide mode and Lighthouse JSON files");
    const results = files.map((file) =>
      checkReport(JSON.parse(fs.readFileSync(file, "utf8")), mode),
    );
    console.log(
      JSON.stringify(
        {
          measurement: "local Lighthouse laboratory budgets; not field CWV or WCAG certification",
          results,
        },
        null,
        2,
      ),
    );
    if (results.some(({ pass }) => !pass)) process.exitCode = 1;
  } catch {
    console.error("[LIGHTHOUSE_BUDGET] FAIL: invalid report, route or mode");
    process.exitCode = 1;
  }
}
