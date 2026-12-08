import "dotenv/config";
import assert from "node:assert/strict";
import { GetBucketCorsCommand, PutBucketCorsCommand } from "@aws-sdk/client-s3";
import { parseStorageConfig, assertLocalStorage } from "../src/config/storage.schema.js";
import { createS3Client } from "../src/lib/storage/s3-storage.js";
import { signStagingUpload } from "../src/lib/storage/presigned-upload.js";
import { createMediaIdentity } from "../src/modules/media/media-domain.js";

const origins = [
  "http://localhost:5173",
  "http://127.0.0.1:5173",
  "http://localhost:4173",
  "http://127.0.0.1:4173",
];
const rule = {
  ID: "corporate-web-admin-local",
  AllowedOrigins: origins,
  AllowedMethods: ["PUT", "GET"],
  AllowedHeaders: ["Content-Type"],
  MaxAgeSeconds: 300,
};
const same = (left: string[] | undefined, right: string[]) =>
  JSON.stringify([...(left ?? [])].sort()) === JSON.stringify([...right].sort());
async function main() {
  const config = parseStorageConfig();
  assertLocalStorage(config);
  const client = createS3Client(config);
  try {
    let exists = false;
    try {
      const result = await client.send(new GetBucketCorsCommand({ Bucket: config.S3_BUCKET }), {
        abortSignal: AbortSignal.timeout(15000),
      });
      const current = result.CORSRules ?? [];
      if (current.length > 0) {
        const first = current[0];
        assert.ok(
          current.length === 1 &&
            first &&
            same(first.AllowedOrigins, origins) &&
            same(first.AllowedMethods, rule.AllowedMethods) &&
            same(first.AllowedHeaders, rule.AllowedHeaders) &&
            same(first.ExposeHeaders, []) &&
            first.MaxAgeSeconds === 300,
          "Existing CORS policy differs; review it before modifying the bucket",
        );
        exists = true;
      }
    } catch (error) {
      if (!(error instanceof Error) || error.name !== "NoSuchCORSConfiguration") throw error;
    }
    if (!exists)
      await client.send(
        new PutBucketCorsCommand({
          Bucket: config.S3_BUCKET,
          CORSConfiguration: { CORSRules: [rule] },
        }),
        { abortSignal: AbortSignal.timeout(15000) },
      );
    const url = await signStagingUpload(
      config,
      client,
      createMediaIdentity().uploadKey,
      "image/png",
      8,
    );
    async function preflight(origin: string) {
      return fetch(url, {
        method: "OPTIONS",
        redirect: "error",
        headers: {
          Origin: origin,
          "Access-Control-Request-Method": "PUT",
          "Access-Control-Request-Headers": "content-type",
        },
        signal: AbortSignal.timeout(15000),
      });
    }
    for (const origin of origins) {
      const result = await preflight(origin);
      assert.ok(
        result.ok && result.headers.get("access-control-allow-origin") === origin,
        "Allowed origin preflight failed",
      );
      assert.ok(
        result.headers
          .get("access-control-allow-methods")
          ?.split(",")
          .some((method) => method.trim() === "PUT"),
        "PUT not allowed",
      );
      assert.ok(
        result.headers
          .get("access-control-allow-headers")
          ?.toLowerCase()
          .split(",")
          .some((header) => header.trim() === "content-type"),
        "Content-Type not allowed",
      );
      await result.body?.cancel();
    }
    const rejectedOrigin = "https://untrusted.example.invalid";
    const denied = await preflight(rejectedOrigin);
    assert.ok(
      !["*", rejectedOrigin].includes(denied.headers.get("access-control-allow-origin") ?? ""),
      "Untrusted origin allowed",
    );
    await denied.body?.cancel();
    console.log(
      `[ADMIN_STORAGE_CORS] PASS: ${exists ? "existing" : "configured"}; 4 allowed origins, 1 denied`,
    );
  } finally {
    client.destroy();
  }
}
main().catch(() => {
  console.error(
    "[ADMIN_STORAGE_CORS] FAIL: check local bucket, permissions, existing policy and SeaweedFS compatibility",
  );
  process.exitCode = 1;
});
