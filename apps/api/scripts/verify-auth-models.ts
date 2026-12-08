import assert from "node:assert/strict";
import { createHash, randomBytes, randomUUID } from "node:crypto";

import { connectDatabase, disconnectDatabase } from "../src/lib/prisma.js";

import { withTransaction } from "../src/lib/transaction.js";

import type { Prisma } from "../src/generated/prisma/client.js";

class RollbackVerification extends Error {}

let passed = 0;

const marker = randomUUID().replaceAll("-", "");

const emailPrefix = `verification-${marker}`;

function check(label: string) {
  passed++;
  console.log(`[AUTH_MODELS] PASS: ${label}`);
}

function tokenHash(): string {
  return createHash("sha256").update(randomBytes(32)).digest("hex");
}

function expiresAt(): Date {
  return new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
}

function userData(suffix: string) {
  return {
    email: `${emailPrefix}-${suffix}@example.invalid`,
    displayName: "Verification User",
    passwordHash: "verification-only-not-a-valid-password-hash",
  };
}

async function rollback(operation: (tx: Prisma.TransactionClient) => Promise<void>) {
  try {
    await withTransaction(async (tx) => {
      await operation(tx);
      throw new RollbackVerification();
    });
  } catch (error) {
    if (error instanceof RollbackVerification) {
      return;
    }

    throw error;
  }

  throw new Error("Transaction rollback was not triggered");
}

async function expectDatabaseError(
  operation: (tx: Prisma.TransactionClient) => Promise<void>,
  expectedCode: string,
) {
  await assert.rejects(
    () => rollback(operation),
    (error: unknown) =>
      typeof error === "object" && error !== null && "code" in error && error.code === expectedCode,
  );
}

async function main() {
  await connectDatabase();

  try {
    await rollback(async (tx) => {
      const user = await tx.user.create({
        data: userData("primary"),
      });

      assert.match(user.id, /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i);
      check("User UUID generation");

      assert.equal(user.role, "AUTHOR");
      check("Least-privilege default role");

      assert.equal(user.isActive, true);
      check("Default account status");

      assert.ok(user.createdAt instanceof Date);
      assert.ok(user.updatedAt instanceof Date);
      check("User timestamps");

      const admin = await tx.user.create({
        data: {
          ...userData("admin"),
          role: "ADMIN",
        },
      });

      assert.equal(admin.role, "ADMIN");

      const editor = await tx.user.create({
        data: {
          ...userData("editor"),
          role: "EDITOR",
        },
      });

      assert.equal(editor.role, "EDITOR");
      check("Role enum persistence");

      const first = await tx.authSession.create({
        data: {
          userId: user.id,
          refreshTokenHash: tokenHash(),
          expiresAt: expiresAt(),
        },
      });

      const second = await tx.authSession.create({
        data: {
          userId: user.id,
          refreshTokenHash: tokenHash(),
          expiresAt: expiresAt(),
        },
      });

      const sessions = await tx.authSession.findMany({
        where: { userId: user.id },
      });

      assert.equal(sessions.length, 2);
      assert.notEqual(first.id, second.id);
      check("Multiple sessions per user");

      assert.equal(first.revokedAt, null);
      assert.equal(first.revocationReason, null);
      assert.ok(first.expiresAt > first.createdAt);
      check("Initial session state");

      const consumed = await tx.consumedRefreshToken.create({
        data: {
          sessionId: first.id,
          tokenHash: tokenHash(),
        },
      });

      const found = await tx.consumedRefreshToken.findUnique({
        where: { tokenHash: consumed.tokenHash },
        include: { session: true },
      });

      assert.equal(found?.sessionId, first.id);
      assert.equal(found?.session.userId, user.id);
      check("Consumed token session relation");

      const revoked = await tx.authSession.update({
        where: { id: first.id },
        data: {
          revokedAt: new Date(),
          revocationReason: "REFRESH_REPLAY",
        },
      });

      assert.ok(revoked.revokedAt);
      assert.equal(revoked.revocationReason, "REFRESH_REPLAY");
      check("Session revocation persistence");

      const otherSession = await tx.authSession.findUniqueOrThrow({
        where: { id: second.id },
      });

      assert.equal(otherSession.revokedAt, null);
      check("Independent session state");

      await tx.authSession.delete({
        where: { id: first.id },
      });

      assert.equal(
        await tx.consumedRefreshToken.count({
          where: { sessionId: first.id },
        }),
        0,
      );

      check("Session deletion cascades to consumed tokens");

      await tx.consumedRefreshToken.create({
        data: {
          sessionId: second.id,
          tokenHash: tokenHash(),
        },
      });

      await tx.user.delete({
        where: { id: user.id },
      });

      assert.equal(
        await tx.authSession.count({
          where: { userId: user.id },
        }),
        0,
      );

      assert.equal(
        await tx.consumedRefreshToken.count({
          where: { sessionId: second.id },
        }),
        0,
      );

      check("User deletion cascades through auth relations");
    });

    await expectDatabaseError(async (tx) => {
      const data = userData("duplicate-email");

      await tx.user.create({ data });
      await tx.user.create({ data });
    }, "P2002");

    check("Unique email constraint");

    await expectDatabaseError(async (tx) => {
      const user = await tx.user.create({
        data: userData("duplicate-session"),
      });

      const data = {
        userId: user.id,
        refreshTokenHash: tokenHash(),
        expiresAt: expiresAt(),
      };

      await tx.authSession.create({ data });
      await tx.authSession.create({ data });
    }, "P2002");

    check("Unique refresh token hash constraint");

    await expectDatabaseError(async (tx) => {
      const user = await tx.user.create({
        data: userData("duplicate-consumed"),
      });

      const session = await tx.authSession.create({
        data: {
          userId: user.id,
          refreshTokenHash: tokenHash(),
          expiresAt: expiresAt(),
        },
      });

      const data = {
        sessionId: session.id,
        tokenHash: tokenHash(),
      };

      await tx.consumedRefreshToken.create({ data });
      await tx.consumedRefreshToken.create({ data });
    }, "P2002");

    check("Unique consumed token hash constraint");

    await expectDatabaseError(async (tx) => {
      await tx.authSession.create({
        data: {
          userId: randomUUID(),
          refreshTokenHash: tokenHash(),
          expiresAt: expiresAt(),
        },
      });
    }, "P2003");

    check("Session foreign key constraint");

    await expectDatabaseError(async (tx) => {
      await tx.consumedRefreshToken.create({
        data: {
          sessionId: randomUUID(),
          tokenHash: tokenHash(),
        },
      });
    }, "P2003");

    check("Consumed token foreign key constraint");

    const remaining = await withTransaction((tx) =>
      tx.user.count({
        where: {
          email: {
            startsWith: emailPrefix,
          },
        },
      }),
    );

    assert.equal(remaining, 0);
    check("Transaction rollback and fixture cleanup");
  } finally {
    await disconnectDatabase();
  }

  check("Database disconnect");

  console.log(`[AUTH_MODELS] ${passed}/19 checks passed`);
}

main().catch((error: unknown) => {
  console.error("[AUTH_MODELS] FAIL", {
    errorName: error instanceof Error ? error.name : "UnknownError",
    code: typeof error === "object" && error !== null && "code" in error ? error.code : undefined,
    completedChecks: passed,
  });

  process.exitCode = 1;
});
