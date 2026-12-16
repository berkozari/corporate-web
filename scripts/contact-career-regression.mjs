import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));

const offline = [
  "build:contracts",
  "db:generate",
  "contact-career:test:contracts",
  "contact:test:submission",
  "contact:test:abuse",
  "contact:test:management",
  "career:test:jobs",
  "career:test:applications",
  "email:test",
  "email:test:outbox",
  "contact-career:test:retention",
  "contact-career:test:ui",
  "contact-career:test:regression",
  "typecheck",
  "lint",
  "format:check",
  "docs:check",
];

const integration = [
  "db:smoke:contact-career-models",
  "db:smoke:email-outbox-models",
  "contact:smoke:submission",
  "contact:smoke:abuse",
  "contact:smoke:management",
  "career:smoke:jobs",
  "career:smoke:applications",
  "email:smoke",
  "email:smoke:outbox",
  "contact-career:smoke:retention",
  "career:smoke:retention",
];

export function buildPlan(args = []) {
  if (args.length > 1 || args.some((arg) => arg !== "--offline" && arg !== "--integration")) {
    throw new Error("Invalid regression mode");
  }

  return args.includes("--integration") ? [...offline, ...integration] : [...offline];
}

export function runRegression(args = [], execute = spawnSync) {
  const plan = buildPlan(args);

  const commands = [
    ...plan.map((script) => ({
      command: "pnpm",
      args: ["run", script],
      label: script,
    })),
    {
      command: "git",
      args: ["diff", "--check"],
      label: "git diff --check",
    },
  ];

  let completed = 0;

  for (const task of commands) {
    console.log(`[CONTACT_CAREER] RUN ${task.label}`);

    const result = execute(task.command, task.args, {
      cwd: root,
      stdio: "inherit",
      shell: false,
      env: process.env,
    });

    if (result.error || result.status !== 0) {
      console.error(`[CONTACT_CAREER] FAIL ${task.label}`);

      return {
        success: false,
        completed,
        total: commands.length,
        failed: task.label,
      };
    }

    completed += 1;

    console.log(`[CONTACT_CAREER] PASS ${task.label}`);
  }

  console.log(`[CONTACT_CAREER] PASS ${completed}/${commands.length} checks`);

  return {
    success: true,
    completed,
    total: commands.length,
  };
}

const isEntry = process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1];

if (isEntry) {
  try {
    const args = process.argv.slice(2);

    if (
      args.includes("--integration") &&
      process.env.CONTACT_CAREER_INTEGRATION_CONFIRMED !== "true"
    ) {
      throw new Error("Local integration confirmation required");
    }

    const result = runRegression(args);

    if (!result.success) {
      process.exitCode = 1;
    }
  } catch (error) {
    console.error(
      "[CONTACT_CAREER] FAIL",
      error instanceof Error ? error.message : "Unknown error",
    );

    process.exitCode = 1;
  }
}
