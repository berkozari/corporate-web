import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export function summarizeBrowser(report) {
  const { expected, unexpected, flaky, skipped, duration } = report?.stats ?? {};
  if (
    ![expected, unexpected, flaky, skipped].every((v) => Number.isSafeInteger(v) && v >= 0) ||
    !Number.isFinite(duration) ||
    duration < 0
  ) {
    throw new Error("Invalid browser report counters");
  }
  return {
    expected,
    unexpected,
    flaky,
    skipped,
    durationMs: duration,
    pass:
      expected === 4 &&
      unexpected === 0 &&
      flaky === 0 &&
      skipped === 0 &&
      Array.isArray(report.errors) &&
      report.errors.length === 0,
  };
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const report = JSON.parse(
      readFileSync(new URL("../test-results/corp-017-browser.json", import.meta.url), "utf8"),
    );
    const result = summarizeBrowser(report);
    console.log(JSON.stringify(result, null, 2));
    if (!result.pass) process.exitCode = 1;
  } catch {
    console.error("[BROWSER_SUMMARY] FAIL: missing or invalid browser report");
    process.exitCode = 1;
  }
}
