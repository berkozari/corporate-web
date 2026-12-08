import type { AuthUser } from "@corporate-web/contracts";
import { prisma } from "../lib/prisma.js";

export interface CreateLoginSession {
  id: string;
  userId: string;
  expectedPasswordHash: string;
  refreshTokenHash: string;
  expiresAt: Date;
}
export interface AuthSessionRepository {
  createForLogin(data: CreateLoginSession): Promise<AuthUser | null>;
}

export class PrismaAuthSessionRepository implements AuthSessionRepository {
  async createForLogin(data: CreateLoginSession): Promise<AuthUser | null> {
    return prisma.$transaction(async (tx) => {
      // Serialize session creation against concurrent updates to the user.
      await tx.$queryRaw`SELECT id FROM users WHERE id = ${data.userId}::uuid FOR UPDATE`;
      const user = await tx.user.findUnique({
        where: { id: data.userId },
        select: {
          id: true,
          email: true,
          displayName: true,
          role: true,
          isActive: true,
          passwordHash: true,
        },
      });
      if (!user?.isActive || user.passwordHash !== data.expectedPasswordHash) return null;
      await tx.authSession.create({
        data: {
          id: data.id,
          userId: data.userId,
          refreshTokenHash: data.refreshTokenHash,
          expiresAt: data.expiresAt,
        },
        select: { id: true },
      });
      return { id: user.id, email: user.email, displayName: user.displayName, role: user.role };
    });
  }
}
