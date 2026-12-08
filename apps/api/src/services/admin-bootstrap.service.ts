import { hashPassword } from "../lib/password.js";

import { bootstrapAdminSchema, type BootstrapAdminInput } from "../schemas/credentials.schema.js";

import type {
  BootstrapAdminResult,
  UserRepository,
} from "../repositories/interfaces/user.repository.interface.js";

export class AdminBootstrapService {
  constructor(private readonly repository: Pick<UserRepository, "bootstrapInitialAdmin">) {}

  async execute(input: BootstrapAdminInput): Promise<BootstrapAdminResult> {
    const validated = bootstrapAdminSchema.parse(input);

    const passwordHash = await hashPassword(validated.password);

    return this.repository.bootstrapInitialAdmin({
      email: validated.email,
      displayName: validated.displayName,
      passwordHash,
    });
  }
}
