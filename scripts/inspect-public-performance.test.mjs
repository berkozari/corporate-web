import test from "node:test";
import assert from "node:assert/strict";
import { summarize, compare } from "./inspect-public-performance.mjs";
const fixture = () => ({
  finalDisplayedUrl: "http://localhost:3100/en",
  lighthouseVersion: "12",
  configSettings: { formFactor: "desktop" },
  categories: { performance: { score: 0.82 } },
  audits: {
    "total-blocking-time": { numericValue: 400 },
    "is-crawlable": { score: 0 },
    "network-requests": {
      details: {
        items: [
          {
            url: "http://localhost:3100/_next/a.js?secret=1",
            resourceType: "Script",
            transferSize: 1000,
          },
          {
            url: "http://localhost:3100/_next/webpack-hmr",
            resourceType: "Script",
            transferSize: 20,
          },
        ],
      },
    },
    "unused-javascript": {
      displayValue: "10 KiB",
      details: { items: [{ url: "http://localhost:3100/_next/a.js?secret=1", wastedBytes: 100 }] },
    },
  },
});
test("summarizes metrics, largest requests and dev hints", () => {
  const r = summarize(fixture());
  assert.equal(r.scores.performance, 82);
  assert.equal(r.metrics.tbtMs, 400);
  assert.equal(r.metrics.cls, null);
  assert.equal(r.networkBytesByType.Script, 1020);
  assert.equal(r.largestRequests[0].url, "http://localhost:3100/_next/a.js");
  assert.equal(r.developmentHints.length, 1);
  assert.equal(r.opportunities[0].resources[0].wastedBytes, 100);
});
test("compares like-for-like reports", () => {
  const f = fixture(),
    b = summarize(f);
  f.audits["total-blocking-time"].numericValue = 150;
  f.categories.performance.score = 0.94;
  const a = summarize(f);
  assert.equal(compare(b, a).scores.performance, 12);
  assert.equal(compare(b, a).metrics.tbtMs, -250);
  assert.throws(() => compare(b, { ...a, formFactor: "mobile" }));
  assert.throws(() => compare(b, { ...a, indexingAudit: 1 }));
});
test("rejects invalid report", () => assert.throws(() => summarize({})));
