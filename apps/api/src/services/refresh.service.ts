import { generateRefreshToken, hashRefreshToken, isRefreshToken } from "../lib/refresh-token.js";
import { signAccessToken } from "../lib/jwt.js";
import { AppError } from "../utils/app-error.js";
import type { RefreshSessionRepository } from "../repositories/refresh-session.repository.js";
import type { LoginResult } from "./auth.service.js";

const denied = () => new AppError("Authentication required", 401, "UNAUTHORIZED");

export class RefreshService {
  constructor(private readonly sessions: RefreshSessionRepository) {}
  async refresh(token: string): Promise<LoginResult> {
    if (!isRefreshToken(token)) throw denied();
    const next = generateRefreshToken();
    const result = await this.sessions.rotate(hashRefreshToken(token), next.tokenHash);
    // The repository transaction has committed at this point.
    if (result.kind !== "rotated") throw denied();
    if (result.expiresAt.getTime() - Date.now() < 2000) throw denied();
    const access = await signAccessToken({
      userId: result.user.id,
      sessionId: result.sessionId,
      sessionExpiresAt: result.expiresAt,
    });
    return {
      user: result.user,
      accessToken: access.token,
      expiresIn: access.expiresIn,
      refreshToken: next.token,
      sessionExpiresAt: result.expiresAt,
    };
  }
}
