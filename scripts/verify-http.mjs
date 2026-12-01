const baseUrl = (process.env.API_SMOKE_BASE_URL ?? "http://127.0.0.1:4000").replace(/\/+$/, "");

const expectedOrigin = process.env.API_SMOKE_ORIGIN ?? "http://localhost:5173";

const results = [];

function assert(condition, message) {
  if (!condition) {
    throw new Error(message);
  }
}

async function check(name, callback) {
  try {
    await callback();

    results.push({
      name,
      success: true,
    });

    console.log(`[HTTP_SMOKE] PASS: ${name}`);
  } catch (error) {
    results.push({
      name,
      success: false,
    });

    console.error(
      `[HTTP_SMOKE] FAIL: ${name} - ${error instanceof Error ? error.message : "Unknown error"}`,
    );
  }
}

async function request(path, options = {}) {
  return fetch(`${baseUrl}${path}`, {
    ...options,
    signal: AbortSignal.timeout(5000),
  });
}

await check("API health endpoint", async () => {
  const response = await request("/api/v1/health");

  assert(response.status === 200, `Unexpected status: ${response.status}`);

  const body = await response.json();

  assert(body.success === true, "Invalid success response");

  assert(body.data?.status === "ok", "Invalid health status");

  assert(body.data?.service === "corporate-web-api", "Unexpected service name");
});

await check("API liveness endpoint", async () => {
  const response = await request("/api/v1/health/live");

  assert(response.status === 200, "Liveness endpoint failed");

  await response.arrayBuffer();
});

await check("Request ID", async () => {
  const response = await request("/api/v1/health");

  const requestId = response.headers.get("x-request-id");

  assert(
    requestId && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(requestId),
    "Missing or invalid request ID",
  );

  await response.arrayBuffer();
});

await check("Unique request IDs", async () => {
  const first = await request("/api/v1/health");
  const second = await request("/api/v1/health");

  const firstId = first.headers.get("x-request-id");
  const secondId = second.headers.get("x-request-id");

  assert(firstId && secondId && firstId !== secondId, "Request IDs are not unique");

  await Promise.all([first.arrayBuffer(), second.arrayBuffer()]);
});

await check("HTTP security headers", async () => {
  const response = await request("/api/v1/health");

  assert(response.headers.get("x-content-type-options") === "nosniff", "Missing security header");

  assert(response.headers.get("x-powered-by") === null, "Unexpected X-Powered-By header");

  await response.arrayBuffer();
});

await check("Health cache policy", async () => {
  const response = await request("/api/v1/health");

  assert(response.headers.get("cache-control") === "no-store", "Invalid health cache policy");

  await response.arrayBuffer();
});

await check("Allowed CORS origin", async () => {
  const response = await request("/api/v1/health", {
    headers: {
      Origin: expectedOrigin,
    },
  });

  assert(
    response.headers.get("access-control-allow-origin") === expectedOrigin,
    "Expected origin is not allowed",
  );

  assert(
    response.headers.get("access-control-allow-credentials") === "true",
    "CORS credentials are not enabled",
  );

  await response.arrayBuffer();
});

await check("Untrusted CORS origin", async () => {
  const response = await request("/api/v1/health", {
    headers: {
      Origin: "https://untrusted.example",
    },
  });

  assert(
    response.headers.get("access-control-allow-origin") === null,
    "Untrusted origin is allowed",
  );

  await response.arrayBuffer();
});

await check("CORS preflight request", async () => {
  const response = await request("/api/v1/health", {
    method: "OPTIONS",
    headers: {
      Origin: expectedOrigin,
      "Access-Control-Request-Method": "GET",
      "Access-Control-Request-Headers": "Authorization",
    },
  });

  assert(response.status === 204, `Unexpected preflight status: ${response.status}`);

  assert(
    response.headers.get("access-control-allow-origin") === expectedOrigin,
    "Invalid preflight origin",
  );

  await response.arrayBuffer();
});

await check("Standardized 404 response", async () => {
  const response = await request("/api/v1/unknown");

  assert(response.status === 404, `Unexpected status: ${response.status}`);

  const body = await response.json();

  assert(body.success === false, "Invalid error response");

  assert(body.error?.code === "RESOURCE_NOT_FOUND", "Invalid error code");

  assert(
    body.error?.requestId === response.headers.get("x-request-id"),
    "Error request ID mismatch",
  );
});

await check("Malformed JSON handling", async () => {
  const response = await request("/api/v1/unknown", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: '{"invalid":}',
  });

  assert(response.status === 400, `Unexpected status: ${response.status}`);

  const body = await response.json();

  assert(body.error?.code === "INVALID_JSON", "Invalid JSON error contract");
});

const passed = results.filter((result) => result.success).length;

console.log(`\n[HTTP_SMOKE] ${passed}/${results.length} checks passed`);

if (passed !== results.length) {
  process.exitCode = 1;
}
