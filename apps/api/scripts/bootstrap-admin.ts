import { readSync } from "node:fs";

import { connectDatabase, disconnectDatabase } from "../src/lib/prisma.js";

import { PrismaUserRepository } from "../src/repositories/user.repository.js";

import { AdminBootstrapService } from "../src/services/admin-bootstrap.service.js";

function readPassword(): string {
  if (process.stdin.isTTY) {
    throw new Error("Secure password input required");
  }

  const buffer = Buffer.alloc(513);

  try {
    let used = 0;

    while (used < buffer.length) {
      const count = readSync(0, buffer, used, buffer.length - used, null);

      if (count === 0) break;

      used += count;
    }

    if (used === 0 || used > 512) {
      throw new Error("Invalid password input length");
    }

    return new TextDecoder("utf-8", {
      fatal: true,
    }).decode(buffer.subarray(0, used));
  } finally {
    buffer.fill(0);
  }
}

async function main() {
  const [email, displayName, ...extra] = process.argv.slice(2);

  if (!email || !displayName || extra.length > 0) {
    console.error("[ADMIN_BOOTSTRAP] FAIL: Invalid arguments");
    process.exitCode = 1;
    return;
  }

  const password = readPassword();

  try {
    await connectDatabase();

    const service = new AdminBootstrapService(new PrismaUserRepository());

    const result = await service.execute({
      email,
      displayName,
      password,
    });

    switch (result) {
      case "created":
        console.log("[ADMIN_BOOTSTRAP] PASS: Administrator created");
        break;

      case "already-exists":
        console.log("[ADMIN_BOOTSTRAP] PASS: Administrator already exists");
        break;

      case "admin-exists":
        console.error("[ADMIN_BOOTSTRAP] FAIL: Bootstrap already completed");
        process.exitCode = 1;
        break;

      case "email-in-use":
        console.error("[ADMIN_BOOTSTRAP] FAIL: Email is unavailable");
        process.exitCode = 1;
        break;
    }
  } finally {
    await disconnectDatabase();
  }
}

main().catch((error: unknown) => {
  console.error("[ADMIN_BOOTSTRAP] FAIL", {
    errorName: error instanceof Error ? error.name : "UnknownError",
  });

  process.exitCode = 1;
});
