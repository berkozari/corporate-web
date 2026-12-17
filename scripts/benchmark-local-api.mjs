import assert from "node:assert/strict";
import { performance } from "node:perf_hooks";
import path from "node:path";
import { fileURLToPath } from "node:url";

const endpoints = [
  "/api/v1/health/live",
  "/api/v1/public/site-configuration/en",
  "/api/v1/public/blog?locale=en",
  "/api/v1/public/job-openings?locale=en",
];

export function localOrigin(value) {
  const url = new URL(value);
  assert.equal(url.protocol, "http:");
  assert.ok(["127.0.0.1", "localhost", "[::1]"].includes(url.hostname));
  assert.ok(url.port && !url.username && !url.password && !url.search && !url.hash);
  assert.equal(url.pathname, "/");
  return url.origin;
}

export function boundedInteger(value, min, max) {
  assert.match(String(value), /^\d+$/);
  const number = Number(value);
  assert.ok(Number.isSafeInteger(number) && number >= min && number <= max);
  return number;
}

export function percentile(values, fraction) {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  return Math.round(sorted[Math.ceil(fraction * sorted.length) - 1] * 100) / 100;
}

async function request(origin, endpoint) {
  const started = performance.now();
  try {
    const response = await fetch(new URL(endpoint, origin), {
      method: "GET",
      redirect: "manual",
      cache: "no-store",
      signal: AbortSignal.timeout(10000),
    });
    await response.arrayBuffer();
    return { status: String(response.status), ms: performance.now() - started };
  } catch {
    return { status: "transport-error", ms: performance.now() - started };
  }
}

export async function benchmark(origin, samples, concurrency) {
  origin = localOrigin(origin);
  samples = boundedInteger(samples, 1, 60);
  concurrency = boundedInteger(concurrency, 1, Math.min(samples, 5));
  const reports = [];
  for (const endpoint of endpoints) {
    const warmups = [];
    for (let i = 0; i < 2; i++) warmups.push(await request(origin, endpoint));
    const results = [];
    let next = 0;
    const started = performance.now();
    await Promise.all(
      Array.from({ length: concurrency }, async () => {
        while (next < samples) {
          next++;
          results.push(await request(origin, endpoint));
        }
      }),
    );
    const seconds = (performance.now() - started) / 1000;
    const ok = results.filter(({ status }) => status === "200");
    const latencies = ok.map(({ ms }) => ms);
    const statuses = {};
    for (const { status } of results) statuses[status] = (statuses[status] ?? 0) + 1;
    reports.push({
      endpoint,
      samples,
      concurrency,
      warmupFailures: warmups.filter(({ status }) => status !== "200").length,
      statuses,
      successful: ok.length,
      errorRate: (samples - ok.length) / samples,
      successfulRequestsPerSecond: Math.round((ok.length / Math.max(seconds, 0.001)) * 100) / 100,
      p50Ms: percentile(latencies, 0.5),
      p95Ms: percentile(latencies, 0.95),
      p99Ms: percentile(latencies, 0.99),
    });
  }
  return {
    measurement:
      "bounded local GET benchmark; successful response latencies only; not capacity certification",
    origin,
    reports,
    pass: reports.every((report) => report.errorRate === 0 && report.warmupFailures === 0),
  };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    assert.equal(
      process.env.LOCAL_BENCHMARK_CONFIRMED,
      "true",
      "Explicit local confirmation required",
    );
    const result = await benchmark(
      process.env.BENCHMARK_API_ORIGIN ?? "http://127.0.0.1:4000",
      process.env.BENCHMARK_SAMPLES ?? "30",
      process.env.BENCHMARK_CONCURRENCY ?? "3",
    );
    console.log(JSON.stringify(result, null, 2));
    if (!result.pass) process.exitCode = 1;
  } catch {
    console.error("[LOCAL_API_BENCHMARK] FAIL: invalid configuration or benchmark failure");
    process.exitCode = 1;
  }
}
