import assert from "node:assert/strict";
import { test } from "node:test";
import { checkReport } from "./check-lighthouse-budget.mjs";

function fixture() {
  return {
    requestedUrl: "http://localhost:3100/en",
    finalDisplayedUrl: "http://localhost:3100/en",
    lighthouseVersion: "fixture",
    configSettings: { formFactor: "mobile" },
    categories: {
      performance: { score: 0.9 },
      accessibility: { score: 0.95 },
      "best-practices": { score: 0.95 },
      seo: { score: 0.95 },
    },
    audits: {
      "largest-contentful-paint": { numericValue: 2500 },
      "cumulative-layout-shift": { numericValue: 0.1 },
      "is-crawlable": { score: 1 },
      "network-requests": { details: { items: [] } },
    },
  };
}

test("public indexing thresholds and exact numeric boundaries", () => {
  const report = fixture();
  assert.equal(checkReport(report, "public-indexing").pass, true);
  report.categories.performance.score = 0.899;
  report.audits["largest-contentful-paint"].numericValue = 2501;
  assert.equal(checkReport(report, "public-indexing").failures.length, 2);
});

test("noindex is intentional only in the correct mode; Admin has no SEO gate", () => {
  const report = fixture();
  report.audits["is-crawlable"].score = 0;
  report.categories.seo.score = 0.2;
  assert.equal(checkReport(report, "public-indexing").pass, false);
  assert.equal(checkReport(report, "public-noindex").pass, true);
  assert.equal(checkReport(report, "admin").seoBudgetApplied, false);
});

test("rejects unexpected redirects, extension requests and missing metrics", () => {
  const report = fixture();
  report.finalDisplayedUrl = "http://localhost:3100/login";
  assert.throws(() => checkReport(report, "admin"));
  report.finalDisplayedUrl = report.requestedUrl;
  report.audits["network-requests"].details.items.push({
    url: "chrome-extension://fixture/script.js",
  });
  delete report.audits["largest-contentful-paint"];
  assert.equal(checkReport(report, "public-indexing").failures.length, 2);
});
