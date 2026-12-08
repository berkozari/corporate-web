import { describe, expect, it, vi } from "vitest";
import {
  S3Client,
  PutObjectCommand,
  HeadObjectCommand,
  DeleteObjectCommand,
  GetObjectCommand,
  HeadBucketCommand,
  CreateBucketCommand,
} from "@aws-sdk/client-s3";
import { parseStorageConfig, assertLocalStorage } from "../../src/config/storage.schema.js";
import {
  assertStorageKey,
  createS3Client,
  createS3Storage,
  initializeStorageBucket,
} from "../../src/lib/storage/s3-storage.js";
import { normalizeStorageError } from "../../src/lib/storage/storage-error.js";

const input = {
  S3_ENDPOINT: "http://127.0.0.1:9004",
  S3_ACCESS_KEY: "fixture",
  S3_SECRET_KEY: "fixture-secret",
};
const config = parseStorageConfig(input);
const key = "media/staging/550e8400-e29b-41d4-a716-446655440000";
function fixture() {
  const client = createS3Client(config);
  const transport = client as unknown as {
    send(
      command: object,
      options?: object,
    ): Promise<{ $metadata: object; ContentLength?: number; ContentType?: string }>;
  };
  const send = vi.spyOn(transport, "send").mockResolvedValue({ $metadata: {} });
  return { client, send, storage: createS3Storage(config, client) };
}

describe("Storage configuration", () => {
  it("sets safe local defaults", () => {
    expect(config.S3_BUCKET).toBe("corporate-web-media");
    expect(config.S3_FORCE_PATH_STYLE).toBe(true);
  });
  it("parses false without truthiness coercion", () => {
    expect(parseStorageConfig({ ...input, S3_FORCE_PATH_STYLE: "false" }).S3_FORCE_PATH_STYLE).toBe(
      false,
    );
  });
  it.each([
    "http://example.com",
    "http://127.0.0.1:9004/path",
    "https://user:secret@example.com",
    "not-a-url",
  ])("rejects endpoint %s", (S3_ENDPOINT) => {
    expect(() => parseStorageConfig({ ...input, S3_ENDPOINT })).toThrow(
      "Invalid storage configuration",
    );
  });
  it("rejects missing credentials", () => {
    expect(() => parseStorageConfig({ ...input, S3_SECRET_KEY: "" })).toThrow();
  });
  it("requires HTTPS in production", () => {
    expect(() => parseStorageConfig({ ...input, NODE_ENV: "production" })).toThrow();
  });
  it("limits maintenance to the local bucket", () => {
    expect(() =>
      assertLocalStorage(parseStorageConfig({ ...input, S3_BUCKET: "other-bucket" })),
    ).toThrow();
  });
});
describe("Storage identity and errors", () => {
  it("accepts staging and original keys", () => {
    expect(() => assertStorageKey(key)).not.toThrow();
    expect(() => assertStorageKey(key.replace("staging", "originals"))).not.toThrow();
  });
  it.each(["../file", "https://example.com/x", "media/staging/file", `${key}/extra`])(
    "rejects key %s",
    (value) => {
      expect(() => assertStorageKey(value)).toThrow();
    },
  );
  it.each([
    [403, "STORAGE_FORBIDDEN"],
    [404, "STORAGE_NOT_FOUND"],
    [409, "STORAGE_CONFLICT"],
    [503, "STORAGE_UNAVAILABLE"],
    [400, "STORAGE_FAILURE"],
  ] as const)("normalizes %s", (status, code) => {
    const result = normalizeStorageError({
      $metadata: { httpStatusCode: status },
      message: "secret",
    });
    expect(result.code).toBe(code);
    expect(result.message).not.toContain("secret");
  });
});
describe("S3 adapter", () => {
  it("uses explicit SDK configuration", async () => {
    const client = createS3Client(config);
    try {
      expect(client).toBeInstanceOf(S3Client);
      expect(client.config.forcePathStyle).toBe(true);
      expect(await client.config.maxAttempts()).toBe(1);
    } finally {
      client.destroy();
    }
  });
  it("puts bounded bytes without a public ACL", async () => {
    const { storage, send } = fixture();
    try {
      await storage.put(key, new Uint8Array([1]), "image/png");
      const command = send.mock.calls[0]?.[0];
      expect(command).toBeInstanceOf(PutObjectCommand);
      expect(command).toMatchObject({
        input: { Bucket: config.S3_BUCKET, Key: key, ContentLength: 1 },
      });
      expect(command).not.toHaveProperty("input.ACL");
    } finally {
      storage.close();
    }
  });
  it("rejects invalid input before transport", async () => {
    const { storage, send } = fixture();
    try {
      await expect(storage.put(key, new Uint8Array(), "image/png")).rejects.toMatchObject({
        code: "STORAGE_INVALID_INPUT",
      });
      expect(send).not.toHaveBeenCalled();
    } finally {
      storage.close();
    }
  });
  it("reads metadata", async () => {
    const { storage, send } = fixture();
    try {
      send.mockResolvedValueOnce({ $metadata: {}, ContentLength: 4, ContentType: "image/png" });
      expect(await storage.head(key)).toMatchObject({ sizeBytes: 4, mimeType: "image/png" });
      expect(send.mock.calls[0]?.[0]).toBeInstanceOf(HeadObjectCommand);
    } finally {
      storage.close();
    }
  });
  it("rejects a missing GET body", async () => {
    const { storage, send } = fixture();
    try {
      await expect(storage.get(key)).rejects.toMatchObject({ code: "STORAGE_FAILURE" });
      expect(send.mock.calls[0]?.[0]).toBeInstanceOf(GetObjectCommand);
    } finally {
      storage.close();
    }
  });
  it("deletes only the requested object", async () => {
    const { storage, send } = fixture();
    try {
      await storage.delete(key);
      expect(send.mock.calls[0]?.[0]).toBeInstanceOf(DeleteObjectCommand);
      expect(send.mock.calls[0]?.[0]).toMatchObject({
        input: { Bucket: config.S3_BUCKET, Key: key },
      });
    } finally {
      storage.close();
    }
  });
  it("does not recreate an existing bucket", async () => {
    const { client, send } = fixture();
    try {
      expect(await initializeStorageBucket(config, client)).toBe("exists");
      expect(send).toHaveBeenCalledTimes(1);
      expect(send.mock.calls[0]?.[0]).toBeInstanceOf(HeadBucketCommand);
    } finally {
      client.destroy();
    }
  });
  it("creates only after a not found response", async () => {
    const { client, send } = fixture();
    try {
      send.mockRejectedValueOnce({ $metadata: { httpStatusCode: 404 } });
      expect(await initializeStorageBucket(config, client)).toBe("created");
      expect(send).toHaveBeenCalledTimes(3);
      expect(send.mock.calls[1]?.[0]).toBeInstanceOf(CreateBucketCommand);
    } finally {
      client.destroy();
    }
  });
  it("does not create after forbidden", async () => {
    const { client, send } = fixture();
    try {
      send.mockRejectedValueOnce({ $metadata: { httpStatusCode: 403 } });
      await expect(initializeStorageBucket(config, client)).rejects.toMatchObject({
        code: "STORAGE_FORBIDDEN",
      });
      expect(send).toHaveBeenCalledTimes(1);
    } finally {
      client.destroy();
    }
  });
});
