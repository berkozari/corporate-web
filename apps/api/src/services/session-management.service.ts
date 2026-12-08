import type { AuthUser, PaginationParams } from "@corporate-web/contracts";
import { verifyAccessToken, type AccessTokenClaims } from "../lib/jwt.js";
import { hashRefreshToken } from "../lib/refresh-token.js";
import { AppError } from "../utils/app-error.js";
import type {
  SessionManagementRepository,
  SessionMutationResult,
} from "../repositories/session-management.repository.js";
export interface AuthenticationContext {
  claims: AccessTokenClaims;
  user: AuthUser;
}
export const authenticationRequired = () =>
  new AppError("Authentication required", 401, "UNAUTHORIZED");
export class SessionManagementService {
  constructor(private readonly sessions: SessionManagementRepository) {}
  async authenticate(header: string | undefined): Promise<AuthenticationContext> {
    const match = /^Bearer ([^\s,]+)$/i.exec(header ?? "");
    if (!match?.[1]) throw authenticationRequired();
    const claims = await verifyAccessToken(match[1]);
    if (!claims) throw authenticationRequired();
    const user = await this.sessions.findActiveUser(claims);
    if (!user) throw authenticationRequired();
    return { claims, user };
  }
  list(context: AuthenticationContext, params: PaginationParams) {
    return this.sessions.listActive(context.claims, params);
  }
  async logout(token: string) {
    await this.sessions.logout(hashRefreshToken(token));
  }
  async logoutAll(context: AuthenticationContext, token: string) {
    this.requireRevoked(await this.sessions.logoutAll(context.claims, hashRefreshToken(token)));
  }
  async revoke(context: AuthenticationContext, id: string) {
    this.requireRevoked(await this.sessions.revokeOwned(context.claims, id));
  }
  private requireRevoked(result: SessionMutationResult) {
    if (result === "unauthorized") throw authenticationRequired();
    if (result === "not-found") throw new AppError("Session not found", 404, "NOT_FOUND");
  }
}
