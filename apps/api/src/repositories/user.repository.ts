import { prisma } from "../lib/prisma.js";
import { emailSchema } from "../schemas/credentials.schema.js";

import type { Prisma } from "../generated/prisma/client.js";

import type {
  AuthenticationUser,
  BootstrapAdminResult,
  CreateInitialAdminData,
  UserRepository,
} from "./interfaces/user.repository.interface.js";

const authenticationUserSelect = {
  id: true,
  email: true,
  displayName: true,
  passwordHash: true,
  role: true,
  isActive: true,
} as const;

export async function findAuthenticationUser(
  client: Pick<Prisma.TransactionClient, "user">,
  email: string,
): Promise<AuthenticationUser | null> {
  return client.user.findUnique({
    where: {
      email: emailSchema.parse(email),
    },
    select: authenticationUserSelect,
  });
}

export async function bootstrapAdminInTransaction(
  tx: Prisma.TransactionClient,
  data: CreateInitialAdminData,
): Promise<BootstrapAdminResult> {
  const email = emailSchema.parse(data.email);

  // Reserved transaction-level lock for admin bootstrap.
  await tx.$queryRaw`
    SELECT 1 AS locked
    FROM pg_advisory_xact_lock(1129271888, 3)
  `;

  const existingUser = await tx.user.findUnique({
    where: { email },
    select: {
      role: true,
      isActive: true,
    },
  });

  if (existingUser) {
    if (existingUser.role === "ADMIN" && existingUser.isActive) {
      return "already-exists";
    }

    return "email-in-use";
  }

  const existingAdmin = await tx.user.findFirst({
    where: {
      role: "ADMIN",
    },
    select: {
      id: true,
    },
  });

  if (existingAdmin) {
    return "admin-exists";
  }

  await tx.user.create({
    data: {
      email,
      displayName: data.displayName,
      passwordHash: data.passwordHash,
      role: "ADMIN",
      isActive: true,
    },
    select: {
      id: true,
    },
  });

  return "created";
}

export class PrismaUserRepository implements UserRepository {
  findByEmail(email: string) {
    return findAuthenticationUser(prisma, email);
  }

  bootstrapInitialAdmin(data: CreateInitialAdminData): Promise<BootstrapAdminResult> {
    return prisma.$transaction((tx) => bootstrapAdminInTransaction(tx, data), {
      isolationLevel: "ReadCommitted",
      maxWait: 5000,
      timeout: 10000,
    });
  }
}
