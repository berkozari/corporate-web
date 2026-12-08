import { existsSync, readFileSync } from "node:fs";

let passed = 0;
let failed = 0;

function check(label, condition) {
  if (condition) {
    passed++;
    console.log("[ADMIN_ARCHITECTURE] PASS: " + label);
  } else {
    failed++;
    console.error("[ADMIN_ARCHITECTURE] FAIL: " + label);
  }
}

const files = [
  "apps/admin/src/main.tsx",
  "apps/admin/src/index.css",
  "apps/admin/src/app/providers/AppProviders.tsx",
  "apps/admin/src/app/providers/QueryProvider.tsx",
  "apps/admin/src/app/router/AppRouter.tsx",
  "apps/admin/src/app/router/router.tsx",
  "apps/admin/src/layout/AdminLayout.tsx",
  "apps/admin/src/components/layout/AdminHeader.tsx",
  "apps/admin/src/components/layout/AdminSidebar.tsx",
  "apps/admin/src/features/dashboard/components/DashboardOverview.tsx",
  "apps/admin/src/pages/dashboard/DashboardPage.tsx",
  "apps/admin/src/pages/error/NotFoundPage.tsx",
  "apps/admin/src/pages/error/RouteErrorPage.tsx",
  "apps/admin/src/lib/query-client.ts",
  "apps/admin/README.md",
  "docs/adr/0025-admin-application-architecture.md",
];

for (const file of files) {
  check(file, existsSync(file));
}

function read(file) {
  return existsSync(file) ? readFileSync(file, "utf8") : "";
}

const entry = read("apps/admin/src/main.tsx");
const router = read("apps/admin/src/app/router/router.tsx");
const config = read("apps/admin/vite.config.ts");
const packageJson = JSON.parse(read("apps/admin/package.json"));

check("StrictMode entry point", entry.includes("<StrictMode>"));
check("Application providers", entry.includes("<AppProviders>"));
check("Application router", entry.includes("<AppRouter />"));
check("Route error fallback", router.includes("errorElement: <RouteErrorPage />"));
check("Not-found fallback", router.includes('path: "*"') && router.includes("<NotFoundPage />"));
check("Vite source alias", config.includes('new URL("./src", import.meta.url)'));

for (const dependency of [
  "react",
  "react-dom",
  "react-router-dom",
  "@tanstack/react-query",
  "axios",
  "react-hook-form",
  "zod",
]) {
  check("Dependency: " + dependency, Boolean(packageJson.dependencies?.[dependency]));
}

for (const command of ["dev", "build", "typecheck", "lint"]) {
  check("Admin script: " + command, Boolean(packageJson.scripts?.[command]));
}

console.log("[ADMIN_ARCHITECTURE] " + passed + "/" + (passed + failed) + " checks passed");

if (failed > 0) process.exitCode = 1;
