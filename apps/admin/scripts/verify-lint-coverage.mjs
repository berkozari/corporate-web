import { readdir } from "node:fs/promises";
import { join } from "node:path";
import { ESLint } from "eslint";
const eslint = new ESLint();
async function collect(dir) {
  const output = [];
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const name = join(dir, entry.name);
    if (entry.isDirectory()) output.push(...(await collect(name)));
    else if (/\.tsx?$/.test(name) && !name.endsWith(".d.ts")) output.push(name);
  }
  return output;
}
function enabled(rule) {
  const severity = Array.isArray(rule) ? rule[0] : rule;
  return severity === 2 || severity === "error";
}
const files = [...(await collect("src")), ...(await collect("tests"))];
if (!files.some((file) => file.startsWith("tests/"))) throw new Error("No admin tests found");
for (const file of files) {
  if (await eslint.isPathIgnored(file)) throw new Error("Lint ignores: " + file);
  const config = await eslint.calculateConfigForFile(file);
  if (!enabled(config?.rules?.["@typescript-eslint/no-unused-vars"]))
    throw new Error("TypeScript lint rule missing: " + file);
  if (
    file.startsWith("src/") &&
    file.endsWith(".tsx") &&
    !enabled(config?.rules?.["react-hooks/rules-of-hooks"])
  )
    throw new Error("React Hooks lint rule missing: " + file);
}
console.log(`[ADMIN_LINT_COVERAGE] PASS: ${files.length} TypeScript source and test files`);
