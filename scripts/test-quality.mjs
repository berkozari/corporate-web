import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const workspaces = ["packages/contracts", "apps/api", "apps/worker", "apps/admin", "apps/web"];
const metrics = ["lines", "branches", "functions", "statements"];
const testPattern = /\.(?:test|spec)\.(?:ts|tsx|js|jsx|mjs|cjs)$/;

function files(root, relative) {
  return readdirSync(path.join(root, relative), { withFileTypes: true }).flatMap((entry) => {
    const name = `${relative}/${entry.name}`;
    if (entry.isDirectory()) return files(root, name);
    return entry.isFile() && testPattern.test(entry.name) ? [name] : [];
  });
}

export function inventory(root) {
  const scopes = [...workspaces.map((workspace) => `${workspace}/tests`), "scripts"];
  const groups = scopes.map((scope) => {
    const found = files(root, scope).sort();
    return {
      scope,
      total: found.length,
      unit: found.filter((file) => file.startsWith(`${scope}/unit/`)).length,
      integration: found.filter((file) => file.startsWith(`${scope}/integration/`)).length,
      mjsTestFiles: found.filter((file) => file.endsWith(".mjs")).length,
      files: found,
    };
  });
  return {
    measurement: "test file inventory; not executed test count or coverage",
    totalFiles: groups.reduce((sum, group) => sum + group.total, 0),
    groups,
  };
}

function summarizeMetrics(value) {
  return Object.fromEntries(
    metrics.map((metric) => {
      const { total, covered } = value?.[metric] ?? {};
      if (
        !Number.isSafeInteger(total) ||
        !Number.isSafeInteger(covered) ||
        total < 0 ||
        covered < 0 ||
        covered > total
      ) {
        throw new Error(`Invalid coverage metric: ${metric}`);
      }
      return [
        metric,
        {
          total,
          covered,
          uncovered: total - covered,
          pct: total === 0 ? null : Math.round((covered / total) * 10000) / 100,
        },
      ];
    }),
  );
}

export function summarizeWorkspace(root, workspace, summary) {
  const totals = summarizeMetrics(summary.total);
  const workspaceRoot = path.resolve(root, workspace);
  const sourceFiles = Object.entries(summary)
    .filter(([file]) => file !== "total")
    .map(([file, value]) => {
      const relative = path.relative(workspaceRoot, path.resolve(workspaceRoot, file));
      if (!relative.startsWith(`src${path.sep}`)) {
        throw new Error(`Coverage file outside source scope: ${workspace}`);
      }
      return { file: relative.split(path.sep).join("/"), metrics: summarizeMetrics(value) };
    });
  if (sourceFiles.length === 0 || totals.lines.total === 0) {
    throw new Error(`Empty source coverage: ${workspace}`);
  }
  const topGaps = [...sourceFiles]
    .filter((entry) => entry.metrics.lines.uncovered > 0 || entry.metrics.branches.uncovered > 0)
    .sort(
      (a, b) =>
        b.metrics.branches.uncovered - a.metrics.branches.uncovered ||
        b.metrics.lines.uncovered - a.metrics.lines.uncovered ||
        a.file.localeCompare(b.file),
    )
    .slice(0, 10);
  return { workspace, sourceFiles: sourceFiles.length, totals, topGaps };
}

export function coverage(root) {
  return {
    measurement:
      "per-workspace Vitest V8 source coverage; excludes separate Node and runtime smoke suites",
    workspaces: workspaces.map((workspace) => {
      const report = path.join(root, workspace, "coverage", "coverage-summary.json");
      return summarizeWorkspace(root, workspace, JSON.parse(readFileSync(report, "utf8")));
    }),
    thresholdsEnforced: false,
  };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const root = fileURLToPath(new URL("../", import.meta.url));
    const command = process.argv[2];
    if (process.argv.length !== 3 || !["inventory", "coverage"].includes(command)) {
      throw new Error("Usage: node scripts/test-quality.mjs inventory|coverage");
    }
    console.log(
      JSON.stringify(command === "inventory" ? inventory(root) : coverage(root), null, 2),
    );
  } catch (error) {
    console.error(
      `[TEST_QUALITY] FAIL: ${error instanceof Error ? error.message : "Unknown error"}`,
    );
    process.exitCode = 1;
  }
}
