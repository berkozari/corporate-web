import "dotenv/config";
import { assertLocalStorage, parseStorageConfig } from "../src/config/storage.schema.js";
import { createS3Client, initializeStorageBucket } from "../src/lib/storage/s3-storage.js";
import { StorageError } from "../src/lib/storage/storage-error.js";

async function main() {
  const config = parseStorageConfig();
  assertLocalStorage(config);
  const client = createS3Client(config);
  try {
    const result = await initializeStorageBucket(config, client);
    console.log(`[STORAGE_INIT] PASS: ${result}`);
  } finally {
    client.destroy();
  }
}
void main().catch((error: unknown) => {
  console.error(
    "[STORAGE_INIT] FAIL",
    error instanceof StorageError ? error.code : "Configuration or initialization error",
  );
  process.exitCode = 1;
});
