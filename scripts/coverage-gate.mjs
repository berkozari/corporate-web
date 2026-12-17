import { fileURLToPath } from "node:url";
import path from "node:path";
import { coverage } from "./test-quality.mjs";

// Floor of the measured Package C baseline (percentage points, not aspirational goals).
export const floors = Object.freeze({
  "packages/contracts": { lines: 89, branches: 70, functions: 65, statements: 87 },
  "apps/api": { lines: 43, branches: 37, functions: 32, statements: 42 },
  "apps/worker": { lines: 23, branches: 20, functions: 23, statements: 23 },
  "apps/admin": { lines: 63, branches: 64, functions: 58, statements: 62 },
  "apps/web": { lines: 50, branches: 41, functions: 51, statements: 48 },
});

export function evaluateCoverage(report) {
  if (
    !Array.isArray(report?.workspaces) ||
    report.workspaces.length !== Object.keys(floors).length
  ) {
    throw new Error("Incomplete coverage workspace inventory");
  }
  const results = Object.entries(floors).map(([workspace, limits]) => {
    const matches = report.workspaces.filter((entry) => entry.workspace === workspace);
    if (
      matches.length !== 1 ||
      !Number.isSafeInteger(matches[0].sourceFiles) ||
      matches[0].sourceFiles < 1
    ) {
      throw new Error(`Missing or duplicate workspace: ${workspace}`);
    }
    const metrics = Object.entries(limits).map(([metric, minimum]) => {
      const { total, covered } = matches[0].totals?.[metric] ?? {};
      if (
        !Number.isSafeInteger(total) ||
        !Number.isSafeInteger(covered) ||
        total <= 0 ||
        covered < 0 ||
        covered > total
      ) {
        throw new Error(`Invalid coverage: ${workspace}/${metric}`);
      }
      return {
        metric,
        minimum,
        total,
        covered,
        pct: Math.round((covered / total) * 10000) / 100,
        pass: covered * 100 >= minimum * total,
      };
    });
    return { workspace, metrics, pass: metrics.every((metric) => metric.pass) };
  });
  return {
    measurement: "Vitest V8 coverage regression floors; not total system coverage",
    results,
    pass: results.every((entry) => entry.pass),
  };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const result = evaluateCoverage(coverage(fileURLToPath(new URL("../", import.meta.url))));
    console.log(JSON.stringify(result, null, 2));
    if (!result.pass) process.exitCode = 1;
  } catch (error) {
    console.error(
      "[COVERAGE_GATE] FAIL:",
      error instanceof Error ? error.message : "Unknown error",
    );
    process.exitCode = 1;
  }
}
