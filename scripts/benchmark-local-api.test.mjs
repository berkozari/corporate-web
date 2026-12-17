import assert from "node:assert/strict";
import http from "node:http";
import { test } from "node:test";
import { benchmark, boundedInteger, localOrigin, percentile } from "./benchmark-local-api.mjs";

test("validates explicit loopback origin and bounds", () => {
  assert.equal(localOrigin("http://127.0.0.1:4000"), "http://127.0.0.1:4000");
  for (const value of [
    "https://example.com:4000",
    "http://example.com:4000",
    "http://127.0.0.1:4000/path",
    "http://u:p@127.0.0.1:4000",
    "http://127.0.0.1:4000/?a=b",
  ])
    assert.throws(() => localOrigin(value));
  assert.equal(boundedInteger("60", 1, 60), 60);
  for (const value of ["0", "61", "1.2", "Infinity"]) {
    assert.throws(() => boundedInteger(value, 1, 60));
  }
  assert.equal(percentile([3, 1, 2, 100], 0.95), 100);
  assert.equal(percentile([], 0.5), null);
});

test("counts only successful latencies and does not follow redirects", async () => {
  let calls = 0;
  const server = http.createServer((req, res) => {
    calls++;
    if (req.url.includes("/blog")) {
      res.writeHead(302, { Location: "/unexpected" });
    } else {
      res.writeHead(200);
    }
    res.end("fixture");
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  try {
    const result = await benchmark(`http://127.0.0.1:${server.address().port}`, 4, 2);
    assert.equal(calls, 24);
    assert.equal(result.reports.length, 4);
    assert.equal(result.pass, false);
    const blog = result.reports.find(({ endpoint }) => endpoint.includes("/blog"));
    assert.equal(blog.errorRate, 1);
    assert.equal(blog.p95Ms, null);
    assert.deepEqual(blog.statuses, { 302: 4 });
    assert.equal(result.reports[0].successful, 4);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});
