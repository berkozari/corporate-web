export type UserRole = "ADMIN" | "EDITOR" | "AUTHOR";

export interface AuthenticationUser {
  id: string;
  email: string;
  displayName: string;
  passwordHash: string;
  role: UserRole;
  isActive: boolean;
}

export interface CreateInitialAdminData {
  email: string;
  displayName: string;
  passwordHash: string;
}

export type BootstrapAdminResult = "created" | "already-exists" | "admin-exists" | "email-in-use";

export interface UserRepository {
  findByEmail(email: string): Promise<AuthenticationUser | null>;

  bootstrapInitialAdmin(data: CreateInitialAdminData): Promise<BootstrapAdminResult>;
}
