import type { AuthUser } from "@corporate-web/contracts";
import { prisma } from "../lib/prisma.js";

export type RotationResult =
  | { kind: "rotated"; user: AuthUser; sessionId: string; expiresAt: Date }
  | { kind: "replay" | "invalid" };

export interface RefreshSessionRepository {
  rotate(currentHash: string, nextHash: string): Promise<RotationResult>;
}

export class PrismaRefreshSessionRepository implements RefreshSessionRepository {
  async rotate(currentHash: string, nextHash: string): Promise<RotationResult> {
    return prisma.$transaction(
      async (tx): Promise<RotationResult> => {
        const current = await tx.authSession.findUnique({
          where: { refreshTokenHash: currentHash },
          select: { id: true, userId: true },
        });
        const consumed = current
          ? null
          : await tx.consumedRefreshToken.findUnique({
              where: { tokenHash: currentHash },
              select: { session: { select: { id: true, userId: true } } },
            });
        const candidate = current ?? consumed?.session;
        if (!candidate) return { kind: "invalid" };

        // Match login's lock order: user first, then session.
        await tx.$queryRaw`SELECT id FROM users WHERE id = ${candidate.userId}::uuid FOR UPDATE`;
        await tx.$queryRaw`SELECT id FROM auth_sessions WHERE id = ${candidate.id}::uuid FOR UPDATE`;
        const session = await tx.authSession.findUnique({
          where: { id: candidate.id },
          select: {
            id: true,
            userId: true,
            expiresAt: true,
            revokedAt: true,
            refreshTokenHash: true,
            user: {
              select: { id: true, email: true, displayName: true, role: true, isActive: true },
            },
          },
        });
        const now = new Date();
        if (
          !session ||
          session.userId !== candidate.userId ||
          session.revokedAt ||
          session.expiresAt <= now
        )
          return { kind: "invalid" };
        if (session.refreshTokenHash !== currentHash) {
          const history = await tx.consumedRefreshToken.findUnique({
            where: { tokenHash: currentHash },
            select: { sessionId: true },
          });
          if (history?.sessionId !== session.id) return { kind: "invalid" };
          await tx.authSession.update({
            where: { id: session.id },
            data: { revokedAt: now, revocationReason: "REFRESH_REPLAY" },
          });
          // Return, do not throw: revocation must commit.
          return { kind: "replay" };
        }
        if (!session.user.isActive || session.expiresAt.getTime() - now.getTime() < 2000)
          return { kind: "invalid" };
        await tx.consumedRefreshToken.create({
          data: { sessionId: session.id, tokenHash: currentHash, consumedAt: now },
        });
        await tx.authSession.update({
          where: { id: session.id },
          data: { refreshTokenHash: nextHash, lastUsedAt: now },
        });
        const { id, email, displayName, role } = session.user;
        return {
          kind: "rotated",
          user: { id, email, displayName, role },
          sessionId: session.id,
          expiresAt: session.expiresAt,
        };
      },
      { isolationLevel: "ReadCommitted", maxWait: 5000, timeout: 10000 },
    );
  }
}
