import { AuthService } from "../services/auth.service.js";
import { PrismaUserRepository } from "../repositories/user.repository.js";
import { PrismaAuthSessionRepository } from "../repositories/auth-session.repository.js";

export const authService = new AuthService(
  new PrismaUserRepository(),
  new PrismaAuthSessionRepository(),
);
