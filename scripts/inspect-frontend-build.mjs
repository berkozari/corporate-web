import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const types = {
  ".js": "javascript",
  ".mjs": "javascript",
  ".css": "css",
  ".woff": "fonts",
  ".woff2": "fonts",
  ".ttf": "fonts",
  ".otf": "fonts",
  ".png": "images",
  ".jpg": "images",
  ".jpeg": "images",
  ".webp": "images",
  ".avif": "images",
  ".svg": "images",
  ".gif": "images",
  ".ico": "images",
};

export function inspectAssets(directory) {
  if (!fs.lstatSync(directory).isDirectory()) throw new Error("Expected a build directory");
  const assets = [];
  function visit(current) {
    for (const entry of fs.readdirSync(current, { withFileTypes: true })) {
      const filename = path.join(current, entry.name);
      if (entry.isDirectory()) visit(filename);
      else if (entry.isFile()) {
        const type = types[path.extname(entry.name).toLowerCase()];
        if (type)
          assets.push({
            file: path.relative(directory, filename),
            type,
            bytes: fs.statSync(filename).size,
          });
      }
    }
  }
  visit(directory);
  if (!assets.some(({ type }) => type === "javascript"))
    throw new Error("No JavaScript build assets found");
  const totals = Object.fromEntries(
    [...new Set(Object.values(types))].map((type) => [type, { files: 0, bytes: 0 }]),
  );
  for (const { type, bytes } of assets) {
    totals[type].files += 1;
    totals[type].bytes += bytes;
  }
  return {
    totalFiles: assets.length,
    totalBytes: assets.reduce((sum, item) => sum + item.bytes, 0),
    totals,
    largest: assets.sort((a, b) => b.bytes - a.bytes || a.file.localeCompare(b.file)).slice(0, 10),
  };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const root = fileURLToPath(new URL("../", import.meta.url));
    console.log(
      JSON.stringify(
        {
          measurement: "uncompressed build asset inventory; not per-route transfer size",
          web: inspectAssets(path.join(root, "apps/web/.next/static")),
          admin: inspectAssets(path.join(root, "apps/admin/dist")),
        },
        null,
        2,
      ),
    );
  } catch {
    console.error(
      "[FRONTEND_BUILD] FAIL: build both applications first; missing or invalid output",
    );
    process.exitCode = 1;
  }
}
