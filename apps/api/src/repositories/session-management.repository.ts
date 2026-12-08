import type {
  AuthUser,
  AuthSessionSummary,
  PaginationParams,
  PaginatedResult,
} from "@corporate-web/contracts";
import { prisma } from "../lib/prisma.js";
import type { Prisma } from "../generated/prisma/client.js";
import type { AccessTokenClaims } from "../lib/jwt.js";
import { createPaginationMeta, getPaginationOffset } from "../utils/pagination.js";

const userSelect = { id: true, email: true, displayName: true, role: true } as const;
const transactionOptions = {
  isolationLevel: "ReadCommitted",
  maxWait: 5000,
  timeout: 10000,
} as const;
export type SessionMutationResult = "revoked" | "unauthorized" | "not-found";
export interface SessionManagementRepository {
  findActiveUser(claims: AccessTokenClaims): Promise<AuthUser | null>;
  listActive(
    claims: AccessTokenClaims,
    params: PaginationParams,
  ): Promise<PaginatedResult<AuthSessionSummary>>;
  logout(hash: string): Promise<void>;
  logoutAll(claims: AccessTokenClaims, hash: string): Promise<SessionMutationResult>;
  revokeOwned(claims: AccessTokenClaims, id: string): Promise<SessionMutationResult>;
}
function activeWhere(claims: AccessTokenClaims, now: Date): Prisma.AuthSessionWhereInput {
  return {
    id: claims.sessionId,
    userId: claims.userId,
    revokedAt: null,
    expiresAt: { gt: now },
    user: { isActive: true },
  };
}
async function lockUser(tx: Prisma.TransactionClient, id: string) {
  await tx.$queryRaw`SELECT id FROM users WHERE id = ${id}::uuid FOR UPDATE`;
}
async function lockSession(tx: Prisma.TransactionClient, id: string) {
  await tx.$queryRaw`SELECT id FROM auth_sessions WHERE id = ${id}::uuid FOR UPDATE`;
}
function tokenStillValid(claims: AccessTokenClaims, now: Date): boolean {
  return claims.expiresAt > Math.floor(now.getTime() / 1000);
}
export class PrismaSessionManagementRepository implements SessionManagementRepository {
  async findActiveUser(claims: AccessTokenClaims): Promise<AuthUser | null> {
    const now = new Date();
    if (!tokenStillValid(claims, now)) return null;
    const row = await prisma.authSession.findFirst({
      where: activeWhere(claims, now),
      select: { user: { select: userSelect } },
    });
    return row?.user ?? null;
  }
  async listActive(
    claims: AccessTokenClaims,
    params: PaginationParams,
  ): Promise<PaginatedResult<AuthSessionSummary>> {
    return prisma.$transaction(
      async (tx) => {
        const where = { userId: claims.userId, revokedAt: null, expiresAt: { gt: new Date() } };
        const total = await tx.authSession.count({ where });
        const rows = await tx.authSession.findMany({
          where,
          orderBy: [{ lastUsedAt: "desc" }, { id: "asc" }],
          skip: getPaginationOffset(params),
          take: params.limit,
          select: { id: true, createdAt: true, lastUsedAt: true, expiresAt: true },
        });
        return {
          items: rows.map((row) => ({
            id: row.id,
            createdAt: row.createdAt.toISOString(),
            lastUsedAt: row.lastUsedAt.toISOString(),
            expiresAt: row.expiresAt.toISOString(),
            isCurrent: row.id === claims.sessionId,
          })),
          pagination: createPaginationMeta(params, total),
        };
      },
      { isolationLevel: "RepeatableRead", maxWait: 5000, timeout: 10000 },
    );
  }
  async logout(hash: string): Promise<void> {
    await prisma.$transaction(async (tx) => {
      const current = await tx.authSession.findUnique({
        where: { refreshTokenHash: hash },
        select: { id: true, userId: true },
      });
      const consumed = current
        ? null
        : await tx.consumedRefreshToken.findUnique({
            where: { tokenHash: hash },
            select: { session: { select: { id: true, userId: true } } },
          });
      const candidate = current ?? consumed?.session;
      if (!candidate) return;
      await lockUser(tx, candidate.userId);
      await lockSession(tx, candidate.id);
      const session = await tx.authSession.findUnique({
        where: { id: candidate.id },
        select: { userId: true, revokedAt: true, refreshTokenHash: true },
      });
      if (!session || session.userId !== candidate.userId || session.revokedAt) return;
      if (session.refreshTokenHash !== hash) {
        const history = await tx.consumedRefreshToken.findUnique({
          where: { tokenHash: hash },
          select: { sessionId: true },
        });
        if (history?.sessionId !== candidate.id) return;
      }
      await tx.authSession.update({
        where: { id: candidate.id },
        data: { revokedAt: new Date(), revocationReason: "LOGOUT" },
      });
    }, transactionOptions);
  }
  async logoutAll(claims: AccessTokenClaims, hash: string): Promise<SessionMutationResult> {
    return prisma.$transaction(async (tx): Promise<SessionMutationResult> => {
      await lockUser(tx, claims.userId);
      await lockSession(tx, claims.sessionId);
      const now = new Date();
      if (!tokenStillValid(claims, now)) return "unauthorized";
      const active = await tx.authSession.findFirst({
        where: { ...activeWhere(claims, now), refreshTokenHash: hash },
        select: { id: true },
      });
      if (!active) return "unauthorized";
      await tx.authSession.updateMany({
        where: { userId: claims.userId, revokedAt: null },
        data: { revokedAt: now, revocationReason: "LOGOUT_ALL" },
      });
      return "revoked";
    }, transactionOptions);
  }
  async revokeOwned(claims: AccessTokenClaims, id: string): Promise<SessionMutationResult> {
    return prisma.$transaction(async (tx): Promise<SessionMutationResult> => {
      await lockUser(tx, claims.userId);
      // All auth mutations take the owner lock first. Never lock another user's session.
      const now = new Date();
      if (!tokenStillValid(claims, now)) return "unauthorized";
      const active = await tx.authSession.findFirst({
        where: activeWhere(claims, now),
        select: { id: true },
      });
      if (!active) return "unauthorized";
      const result = await tx.authSession.updateMany({
        where: { id, userId: claims.userId, revokedAt: null, expiresAt: { gt: now } },
        data: { revokedAt: now, revocationReason: "USER_REVOKED" },
      });
      return result.count === 1 ? "revoked" : "not-found";
    }, transactionOptions);
  }
}
