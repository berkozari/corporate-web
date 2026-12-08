import { randomBytes, randomUUID } from "node:crypto";
import type { AuthUser } from "@corporate-web/contracts";
import { hashPassword, verifyPassword } from "../lib/password.js";
import { signAccessToken } from "../lib/jwt.js";
import { generateRefreshToken, getSessionExpiresAt } from "../lib/refresh-token.js";
import { AppError } from "../utils/app-error.js";
import type { UserRepository } from "../repositories/interfaces/user.repository.interface.js";
import type { AuthSessionRepository } from "../repositories/auth-session.repository.js";
import { loginRequestSchema, type LoginInput } from "../schemas/auth.schema.js";

let dummyHash: Promise<string> | undefined;
function getDummyHash() {
  dummyHash ??= hashPassword(randomBytes(32).toString("hex")).catch((error: unknown) => {
    dummyHash = undefined;
    throw error;
  });
  return dummyHash;
}
function invalidCredentials() {
  return new AppError("Invalid email or password", 401, "UNAUTHORIZED");
}
export interface LoginResult {
  user: AuthUser;
  accessToken: string;
  expiresIn: number;
  refreshToken: string;
  sessionExpiresAt: Date;
}
export class AuthService {
  constructor(
    private readonly users: Pick<UserRepository, "findByEmail">,
    private readonly sessions: AuthSessionRepository,
  ) {}

  async login(input: LoginInput): Promise<LoginResult> {
    const { email, password } = loginRequestSchema.parse(input);
    const dummy = await getDummyHash();
    const user = await this.users.findByEmail(email);
    const verified = await verifyPassword(password, user?.passwordHash ?? dummy);
    if (!user || !verified || !user.isActive) throw invalidCredentials();

    const sessionId = randomUUID();
    const sessionExpiresAt = getSessionExpiresAt();
    const refresh = generateRefreshToken();
    const access = await signAccessToken({ userId: user.id, sessionId, sessionExpiresAt });
    const safeUser = await this.sessions.createForLogin({
      id: sessionId,
      userId: user.id,
      expectedPasswordHash: user.passwordHash,
      refreshTokenHash: refresh.tokenHash,
      expiresAt: sessionExpiresAt,
    });
    if (!safeUser) throw invalidCredentials();
    return {
      user: safeUser,
      accessToken: access.token,
      expiresIn: access.expiresIn,
      refreshToken: refresh.token,
      sessionExpiresAt,
    };
  }
}
