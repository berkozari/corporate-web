import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { connect } from "node:net";
import { loadEnvFile } from "node:process";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));

const envFile = fileURLToPath(new URL("../.env", import.meta.url));

if (existsSync(envFile)) {
  loadEnvFile(envFile);
}

const config = {
  postgresPort: Number(process.env.POSTGRES_PORT ?? 5435),
  redisPort: Number(process.env.REDIS_PORT ?? 6382),
  s3Port: Number(process.env.S3_API_PORT ?? 9004),
  mailpitSmtpPort: Number(process.env.MAILPIT_SMTP_PORT ?? 1025),
  mailpitUiPort: Number(process.env.MAILPIT_UI_PORT ?? 8025),
};

const results = [];

function compose(...args) {
  return execFileSync("docker", ["compose", ...args], {
    cwd: root,
    encoding: "utf8",
    timeout: 15000,
    stdio: ["ignore", "pipe", "pipe"],
  }).trim();
}

function assert(condition, message) {
  if (!condition) {
    throw new Error(message);
  }
}

async function check(name, callback) {
  try {
    await callback();

    results.push({ name, success: true });

    console.log(`[INFRA] PASS: ${name}`);
  } catch (error) {
    results.push({ name, success: false });

    console.error(
      `[INFRA] FAIL: ${name} - ${error instanceof Error ? error.message : "Unknown error"}`,
    );
  }
}

async function verifyTcp(port) {
  await new Promise((resolve, reject) => {
    const socket = connect({
      host: "127.0.0.1",
      port,
    });

    socket.setTimeout(5000);

    socket.once("connect", () => {
      socket.destroy();
      resolve();
    });

    socket.once("error", (error) => {
      socket.destroy();
      reject(error);
    });

    socket.once("timeout", () => {
      socket.destroy();

      reject(new Error(`TCP timeout on port ${port}`));
    });
  });
}

async function verifyHttp(url) {
  const response = await fetch(url, {
    signal: AbortSignal.timeout(5000),
  });

  await response.arrayBuffer();

  assert(response.ok, `Unexpected HTTP status: ${response.status}`);
}

// 1. Docker Compose

await check("Docker Compose configuration", () => {
  compose("config", "--quiet");
});

// 2. PostgreSQL TCP

await check("PostgreSQL TCP connection", () => verifyTcp(config.postgresPort));

// 3. PostgreSQL SQL

await check("PostgreSQL SQL execution", () => {
  const result = compose(
    "exec",
    "-T",
    "postgres",
    "sh",
    "-c",
    'psql -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d "$POSTGRES_DB" -Atc "SELECT 1"',
  );

  assert(result === "1", "Unexpected PostgreSQL result");
});

// 4. Redis TCP

await check("Redis TCP connection", () => verifyTcp(config.redisPort));

// 5. Redis PING

await check("Redis PING", () => {
  const result = compose("exec", "-T", "redis", "redis-cli", "ping");

  assert(result === "PONG", "Redis PING failed");
});

// 6. Redis persistence

await check("Redis AOF persistence", () => {
  const result = compose(
    "exec",
    "-T",
    "redis",
    "redis-cli",
    "--raw",
    "CONFIG",
    "GET",
    "appendonly",
  );

  assert(result.split(/\r?\n/).at(-1) === "yes", "Redis AOF is disabled");
});

// 7. Redis eviction policy

await check("Redis eviction policy", () => {
  const result = compose(
    "exec",
    "-T",
    "redis",
    "redis-cli",
    "--raw",
    "CONFIG",
    "GET",
    "maxmemory-policy",
  );

  assert(result.split(/\r?\n/).at(-1) === "noeviction", "Unexpected Redis eviction policy");
});

// 8. SeaweedFS master

await check("Object storage master health", () => {
  compose(
    "exec",
    "-T",
    "storage",
    "wget",
    "-q",
    "-O",
    "/dev/null",
    "http://127.0.0.1:9333/cluster/status",
  );
});

// 9. S3 gateway TCP

await check("S3 gateway TCP connection", () => verifyTcp(config.s3Port));

// 10. S3 anonymous access

await check("S3 gateway authentication required", async () => {
  const response = await fetch(`http://127.0.0.1:${config.s3Port}/`, {
    signal: AbortSignal.timeout(5000),
  });

  const body = await response.text();

  assert(
    response.status === 403 && /AccessDenied|InvalidAccessKeyId/i.test(body),
    `Unexpected anonymous S3 response: ${response.status}`,
  );
});

// 11. Mailpit readiness

await check("Mailpit readiness", () =>
  verifyHttp(`http://127.0.0.1:${config.mailpitUiPort}/readyz`),
);

// 12. Mailpit SMTP

await check("Mailpit SMTP TCP connection", () => verifyTcp(config.mailpitSmtpPort));

// Summary

const passed = results.filter((result) => result.success).length;

console.log(`\n[INFRA] ${passed}/${results.length} checks passed`);

if (passed !== results.length) {
  process.exitCode = 1;
}
