import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { cpSync, existsSync, mkdirSync } from "node:fs";
import { createServer } from "node:net";
import { createRequire } from "node:module";
import { resolve, dirname } from "node:path";
import { loadEnvFile } from "node:process";
import { setTimeout as delay } from "node:timers/promises";
import { browserPorts, createBrowserEnv } from "./browser-e2e-env.mjs";

const apiDir = process.cwd();
const root = resolve(apiDir, "../..");
const children = [];
let interrupted = false;
let stage = "guard";
function interrupt() {
  interrupted = true;
  for (const child of children) child.kill("SIGTERM");
}
process.on("SIGINT", interrupt);
process.on("SIGTERM", interrupt);

function launch(file, args, cwd, env, stdio = "ignore") {
  const child = spawn(process.execPath, [file, ...args], { cwd, env, stdio });
  child.on("error", () => {
    /* exit is checked by readiness or wait */
  });
  children.push(child);
  return child;
}
async function stop(child) {
  if (!child.pid || child.exitCode !== null || child.signalCode !== null) return;
  const done = once(child, "exit").catch(() => {});
  child.kill("SIGTERM");
  await Promise.race([done, delay(3000)]);
  if (child.exitCode === null && child.signalCode === null) {
    child.kill("SIGKILL");
    await done;
  }
}
async function freePort(port) {
  const server = createServer();
  await new Promise((done, reject) => {
    server.once("error", reject);
    server.listen(port, "127.0.0.1", done);
  });
  await new Promise((done, reject) => server.close((error) => (error ? reject(error) : done())));
}
async function ready(child, url) {
  const deadline = Date.now() + 45_000;
  while (
    Date.now() < deadline &&
    !interrupted &&
    child.pid &&
    child.exitCode === null &&
    child.signalCode === null
  ) {
    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(3000), redirect: "manual" });
      await response.body?.cancel();
      if (response.status === 200) return;
    } catch {
      /* bounded startup polling */
    }
    await delay(250);
  }
  throw new Error("Child server did not become ready");
}

async function main() {
  if (!existsSync(resolve(apiDir, "prisma/schema.prisma")))
    throw new Error("Run through API workspace command");
  if (existsSync(resolve(apiDir, ".env"))) loadEnvFile(resolve(apiDir, ".env"));
  const env = createBrowserEnv(process.env);
  Object.assign(process.env, env);
  const adminDir = resolve(root, "apps/admin");
  const webDir = resolve(root, "apps/web");
  const standalone = resolve(webDir, ".next/standalone/apps/web");
  const vite = resolve(
    dirname(createRequire(resolve(adminDir, "package.json")).resolve("vite/package.json")),
    "bin/vite.js",
  );
  const cli = resolve(
    dirname(createRequire(resolve(root, "package.json")).resolve("@playwright/test/package.json")),
    "cli.js",
  );
  if (
    ![
      resolve(adminDir, "dist/index.html"),
      resolve(standalone, "server.js"),
      resolve(webDir, ".next/static"),
      vite,
      cli,
    ].every(existsSync)
  )
    throw new Error("Build admin and web and install Playwright first");
  stage = "ports";
  for (const port of Object.values(browserPorts)) await freePort(port);
  // Next standalone requires these assets next to the emitted server.
  mkdirSync(resolve(standalone, ".next/static"), { recursive: true });
  cpSync(resolve(webDir, ".next/static"), resolve(standalone, ".next/static"), { recursive: true });
  if (existsSync(resolve(webDir, "public")))
    cpSync(resolve(webDir, "public"), resolve(standalone, "public"), { recursive: true });
  stage = "fixture";
  const { prisma, connectDatabase, disconnectDatabase } = await import("../src/lib/prisma.js");
  const { createApp } = await import("../src/app.js");
  const { hashPassword } = await import("../src/lib/password.js");
  const run = randomUUID();
  const password = `Browser-${randomUUID()}-Aa1!`;
  const ids = [];
  let server;
  try {
    await connectDatabase();
    // Verify the actual DB selected by the connection, not just the supplied URL.
    const rows =
      await prisma.$queryRaw`SELECT current_database() AS name, current_schema() AS schema`;
    if (rows[0]?.name !== "corporate_web_test" || rows[0]?.schema !== "public")
      throw new Error("Unexpected database identity");
    const hash = await hashPassword(password);
    const adminEmail = `corp017-${run}-admin@example.invalid`;
    const authorEmail = `corp017-${run}-author@example.invalid`;
    for (const [email, role] of [
      [adminEmail, "ADMIN"],
      [authorEmail, "AUTHOR"],
    ]) {
      const user = await prisma.user.create({
        data: { email, role, displayName: "Browser QA fixture", passwordHash: hash },
      });
      ids.push(user.id);
    }
    if (interrupted) throw new Error("Interrupted");
    stage = "api";
    server = createApp().listen(browserPorts.api, "127.0.0.1");
    await once(server, "listening");
    const apiOrigin = `http://127.0.0.1:${browserPorts.api}`;
    const adminOrigin = `http://127.0.0.1:${browserPorts.admin}`;
    const webOrigin = `http://127.0.0.1:${browserPorts.web}`;
    // Browser and frontend processes do not receive database or signing secrets.
    const cleanEnv = { ...process.env };
    for (const key of Object.keys(cleanEnv)) {
      if (/^(DATABASE_|AUTH_|S3_|REDIS_|SMTP_|EMAIL_)/.test(key)) delete cleanEnv[key];
    }
    stage = "frontends";
    const admin = launch(
      vite,
      ["preview", "--host", "127.0.0.1", "--port", String(browserPorts.admin), "--strictPort"],
      adminDir,
      { ...cleanEnv, NODE_ENV: "production" },
    );
    const web = launch(resolve(standalone, "server.js"), [], standalone, {
      ...cleanEnv,
      NODE_ENV: "production",
      HOSTNAME: "127.0.0.1",
      PORT: String(browserPorts.web),
      CMS_API_ORIGIN: apiOrigin,
      SITE_ORIGIN: webOrigin,
      SITE_INDEXING_ENABLED: "false",
    });
    await ready(admin, `${adminOrigin}/login`);
    await ready(web, `${webOrigin}/en`);
    if (interrupted) throw new Error("Interrupted");
    stage = "playwright";
    const runner = launch(
      cli,
      ["test", "--config=playwright.config.mjs"],
      root,
      {
        ...cleanEnv,
        CORP017_BROWSER_RUN: run,
        CORP017_BROWSER_PASSWORD: password,
        CORP017_BROWSER_ADMIN_EMAIL: adminEmail,
        CORP017_BROWSER_AUTHOR_EMAIL: authorEmail,
      },
      "inherit",
    );
    const [code] = await once(runner, "exit");
    if (code !== 0 || interrupted) throw new Error("Browser tests failed");
  } finally {
    try {
      for (const child of [...children].reverse()) await stop(child);
      if (server?.listening)
        await new Promise((done) => {
          server.close(done);
          server.closeAllConnections();
        });
    } finally {
      try {
        if (ids.length) {
          // Only pages created by this run's random users and slug prefix.
          const pages = await prisma.page.findMany({
            where: { createdById: { in: ids }, slug: { startsWith: `corp017-${run}` } },
            select: { id: true },
          });
          for (const { id } of pages) {
            await prisma.$transaction(async (tx) => {
              await tx.mediaReference.deleteMany({
                where: { ownerKey: { startsWith: `page:${id}:` } },
              });
              await tx.analyticsEvent.deleteMany({
                where: { contentId: id, pageCategory: "CMS_PAGE" },
              });
              await tx.page.deleteMany({ where: { id, createdById: { in: ids } } });
            });
          }
          await prisma.user.deleteMany({ where: { id: { in: ids } } });
        }
      } finally {
        await disconnectDatabase();
      }
    }
  }
  console.log("[CORP017_BROWSER] PASS: browser suite and fixture cleanup");
}

try {
  await main();
} catch (error) {
  console.error("[CORP017_BROWSER] FAIL", {
    stage,
    errorName: error instanceof Error ? error.name : "UnknownError",
  });
  process.exitCode = 1;
} finally {
  process.removeListener("SIGINT", interrupt);
  process.removeListener("SIGTERM", interrupt);
}
