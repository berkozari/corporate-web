import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";

import { connectDatabase, disconnectDatabase } from "../src/lib/prisma.js";

import { withTransaction } from "../src/lib/transaction.js";

import { hashPassword, verifyPassword } from "../src/lib/password.js";

import {
  bootstrapAdminInTransaction,
  findAuthenticationUser,
} from "../src/repositories/user.repository.js";

class RollbackVerification extends Error {}

let passed = 0;

const prefix = `verification-${randomUUID()}`;

const authorEmail = `${prefix}-author@example.invalid`;
const adminEmail = `${prefix}-admin@example.invalid`;
const otherEmail = `${prefix}-other@example.invalid`;

function check(label: string) {
  passed++;
  console.log(`[ADMIN_SMOKE] PASS: ${label}`);
}

async function main() {
  const password = randomBytes(32).toString("base64url");

  const passwordHash = await hashPassword(password);
  const replacementHash = await hashPassword(randomBytes(32).toString("base64url"));

  const adminData = {
    email: adminEmail,
    displayName: "Verification Admin",
    passwordHash,
  };

  try {
    await connectDatabase();

    try {
      await withTransaction(async (tx) => {
        const originalAdmin = await tx.user.findFirst({
          where: { role: "ADMIN" },
          orderBy: { id: "asc" },
        });

        const author = await tx.user.create({
          data: {
            email: authorEmail,
            displayName: "Verification Author",
            passwordHash,
            role: "AUTHOR",
          },
        });

        const found = await findAuthenticationUser(tx, ` ${authorEmail.toUpperCase()} `);

        assert.equal(found?.id, author.id);
        check("Normalized authentication lookup");

        assert.equal(
          await bootstrapAdminInTransaction(tx, {
            ...adminData,
            email: authorEmail,
          }),
          "email-in-use",
        );

        const unchangedAuthor = await tx.user.findUniqueOrThrow({
          where: { id: author.id },
        });

        assert.equal(unchangedAuthor.role, "AUTHOR");
        assert.equal(unchangedAuthor.passwordHash, passwordHash);

        check("Existing user cannot be elevated");

        if (!originalAdmin) {
          assert.equal(await bootstrapAdminInTransaction(tx, adminData), "created");

          const admin = await tx.user.findUniqueOrThrow({
            where: { email: adminEmail },
          });

          assert.equal(admin.role, "ADMIN");
          assert.equal(admin.isActive, true);

          assert.equal(await verifyPassword(password, admin.passwordHash), true);

          check("Initial administrator creation");

          assert.equal(
            await bootstrapAdminInTransaction(tx, {
              ...adminData,
              passwordHash: replacementHash,
            }),
            "already-exists",
          );

          const unchangedAdmin = await tx.user.findUniqueOrThrow({
            where: { id: admin.id },
          });

          assert.equal(unchangedAdmin.passwordHash, admin.passwordHash);

          check("Idempotency without password replacement");
        } else {
          assert.equal(await bootstrapAdminInTransaction(tx, adminData), "admin-exists");

          check("Existing administrator blocks bootstrap");

          const result = await bootstrapAdminInTransaction(tx, {
            ...adminData,
            email: originalAdmin.email,
            passwordHash: replacementHash,
          });

          assert.equal(result, originalAdmin.isActive ? "already-exists" : "email-in-use");

          const unchangedAdmin = await tx.user.findUniqueOrThrow({
            where: { id: originalAdmin.id },
          });

          assert.equal(unchangedAdmin.passwordHash, originalAdmin.passwordHash);

          assert.equal(unchangedAdmin.isActive, originalAdmin.isActive);

          check("Existing administrator remains unchanged");
        }

        assert.equal(
          await bootstrapAdminInTransaction(tx, {
            ...adminData,
            email: otherEmail,
          }),
          "admin-exists",
        );

        check("Additional administrator blocked");

        throw new RollbackVerification();
      });

      throw new Error("Rollback was not triggered");
    } catch (error) {
      if (!(error instanceof RollbackVerification)) {
        throw error;
      }
    }

    const remaining = await withTransaction((tx) =>
      tx.user.count({
        where: {
          email: { startsWith: prefix },
        },
      }),
    );

    assert.equal(remaining, 0);

    check("Transaction rollback and fixture cleanup");
  } finally {
    await disconnectDatabase();
  }

  console.log(`[ADMIN_SMOKE] ${passed}/6 checks passed`);
}

main().catch((error: unknown) => {
  console.error("[ADMIN_SMOKE] FAIL", {
    errorName: error instanceof Error ? error.name : "UnknownError",
    completedChecks: passed,
  });

  process.exitCode = 1;
});
