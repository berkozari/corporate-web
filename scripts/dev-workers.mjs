import { spawn } from "node:child_process";

// Use separate POSIX process groups so descendants (pnpm/tsx/watch) stop too.
if (process.platform === "win32") {
  throw new Error("Use worker:system and worker:media separately on Windows");
}
const children = new Map();
let stopping = false;
let exitCode = 0;
let timer;
let forceAt = 0;
const groupSignal = (pid, signal) => {
  try {
    process.kill(-pid, signal);
    return true;
  } catch (error) {
    if (error.code === "ESRCH") return false;
    throw error;
  }
};
function stop(code = 0) {
  if (code !== 0) exitCode = code;
  if (stopping) return;
  stopping = true;
  forceAt = Date.now() + 150_000;
  for (const child of children.values()) if (child.pid) groupSignal(child.pid, "SIGTERM");
  timer = setInterval(() => {
    const remaining = [...children.values()].filter(
      (child) => child.pid && groupSignal(child.pid, 0),
    );
    if (!remaining.length && [...children.values()].every((child) => child.finished)) {
      clearInterval(timer);
      process.exitCode = exitCode;
    } else if (Date.now() >= forceAt) {
      for (const child of remaining) groupSignal(child.pid, "SIGKILL");
      clearInterval(timer);
      process.exitCode = exitCode || 1;
      console.error("[DEV_WORKERS] Graceful shutdown timed out");
    }
  }, 100);
}
process.on("SIGINT", () => stop());
process.on("SIGTERM", () => stop());
for (const name of ["worker:system", "worker:media"]) {
  const child = spawn("pnpm", ["run", name], { stdio: "inherit", detached: true });
  children.set(name, child);
  child.on("error", () => {
    console.error(`[DEV_WORKERS] Failed to start ${name}`);
    stop(1);
  });
  child.on("close", (code, signal) => {
    child.finished = true;
    if (!stopping) {
      console.error(`[DEV_WORKERS] ${name} exited unexpectedly (${code ?? signal})`);
      stop(code || 1);
    } else if (code && code !== 143 && code !== 130) {
      exitCode = code;
    }
  });
}
console.log("[DEV_WORKERS] Started system and media processes");
