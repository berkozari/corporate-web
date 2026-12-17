import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { composeEnvironment, fixtureEnv, validateProductionEnv } from "./production-compose.mjs";

const realLike = () => ({
  ...fixtureEnv(),
  PUBLIC_HOST: "site.corporate-demo.net",
  ADMIN_HOST: "admin.corporate-demo.net",
  S3_ENDPOINT: "https://objects.corporate-demo.net",
});

test("build fixtures are explicitly distinguished from production config", () => {
  const input = fixtureEnv();
  assert.throws(() => validateProductionEnv(input), /PUBLIC_HOST/);
  assert.deepEqual(validateProductionEnv(input, { fixture: true }), input);
  const production = realLike();
  assert.deepEqual(validateProductionEnv(production), production);
});

test("rejects malformed or identical hosts and nginx injection", () => {
  for (const host of [
    "127.0.0.1",
    "https://site.test",
    "site.example.com",
    "a.net; return 200",
    "a.net\nfoo",
    "a.net:443",
  ]) {
    assert.throws(() => validateProductionEnv({ ...realLike(), PUBLIC_HOST: host }), /PUBLIC_HOST/);
  }
  const input = realLike();
  assert.throws(
    () => validateProductionEnv({ ...input, ADMIN_HOST: input.PUBLIC_HOST }),
    /distinct application hosts/,
  );
});

test("rejects non-HTTPS, credential-bearing and private-name storage origins", () => {
  for (const endpoint of [
    "http://objects.corporate-demo.net",
    "https://user:pass@objects.corporate-demo.net",
    "https://objects.corporate-demo.net/path",
    "https://storage",
    "https://127.0.0.1",
    "https://objects.corporate-demo.net/",
  ]) {
    assert.throws(
      () => validateProductionEnv({ ...realLike(), S3_ENDPOINT: endpoint }),
      /S3_ENDPOINT/,
    );
  }
});

test("rejects short, reused and unsafe service secrets without printing them", () => {
  const input = realLike();
  assert.throws(
    () => validateProductionEnv({ ...input, AUTH_CSRF_SECRET: input.AUTH_JWT_SECRET }),
    /distinct signing/,
  );
  assert.throws(
    () => validateProductionEnv({ ...input, POSTGRES_PASSWORD: "secret-not-for-logs" }),
    (error) =>
      error.message.includes("POSTGRES_PASSWORD") && !error.message.includes("secret-not-for-logs"),
  );
  assert.throws(
    () => validateProductionEnv({ ...input, REDIS_PASSWORD: "a".repeat(64) }),
    /REDIS_PASSWORD/,
  );
});

test("rejects unsupported images, unknown configuration and invalid bucket fields", () => {
  assert.throws(
    () => validateProductionEnv({ ...realLike(), NODE_IMAGE: "node:latest" }),
    /NODE_IMAGE/,
  );
  assert.throws(
    () => validateProductionEnv({ ...realLike(), COMPOSE_FILE: "compose.yml" }),
    /unknown field/,
  );
  assert.throws(
    () => validateProductionEnv({ ...realLike(), S3_BUCKET: "bad/bucket" }),
    /S3_BUCKET/,
  );
});

test("shell Compose settings and credentials cannot override explicit validated values", () => {
  const values = realLike();
  const result = composeEnvironment(
    {
      PATH: "/bin",
      COMPOSE_FILE: "compose.yml",
      COMPOSE_PROJECT_NAME: "corporate-web",
      AUTH_JWT_SECRET: "bad",
      PUBLIC_HOST: "wrong",
    },
    values,
  );
  assert.equal(result.PATH, "/bin");
  assert.equal(result.COMPOSE_FILE, undefined);
  assert.equal(result.COMPOSE_PROJECT_NAME, undefined);
  assert.equal(result.AUTH_JWT_SECRET, values.AUTH_JWT_SECRET);
  assert.equal(result.PUBLIC_HOST, values.PUBLIC_HOST);
});

test("deployment config keeps proxy identity and private data network explicit", () => {
  const compose = readFileSync(new URL("../compose.production.yml", import.meta.url), "utf8");
  const nginx = readFileSync(new URL("../deploy/nginx/proxy.conf", import.meta.url), "utf8");
  const edge = readFileSync(new URL("../deploy/nginx/edge.conf.template", import.meta.url), "utf8");
  assert.match(compose, /TRUSTED_PROXY_IPS: 172\.30\.18\.10/);
  assert.match(compose, /ipv4_address: 172\.30\.18\.10/);
  assert.match(compose, /data:\s+internal: true/);
  assert.equal((compose.match(/^ {4}ports:/gm) ?? []).length, 1);
  assert.match(nginx, /proxy_set_header X-Forwarded-For \$remote_addr;/);
  assert.doesNotMatch(nginx, /\$proxy_add_x_forwarded_for/);
  assert.match(edge, /location \^~ \/api\/v1\/ \{ return 404; \}/);
});
