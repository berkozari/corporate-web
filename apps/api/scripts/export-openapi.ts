import { existsSync, readFileSync, writeFileSync } from "node:fs";

import { openApiDocument } from "../src/docs/openapi.spec.js";

const destination = new URL("../docs/openapi/openapi.json", import.meta.url);

const checkOnly = process.argv.includes("--check");

if (checkOnly) {
  if (!existsSync(destination)) {
    console.error("[OPENAPI] FAIL: Specification missing");

    process.exit(1);
  }

  const existing: unknown = JSON.parse(readFileSync(destination, "utf8"));

  if (JSON.stringify(existing) !== JSON.stringify(openApiDocument)) {
    console.error("[OPENAPI] FAIL: Specification drift");

    process.exit(1);
  }

  console.log("[OPENAPI] PASS: Specification synchronized");
} else {
  writeFileSync(destination, JSON.stringify(openApiDocument, null, 2) + "\n");

  console.log("[OPENAPI] PASS: Specification generated");
}
