import * as argon2 from "argon2";

import { PASSWORD_POLICY } from "../constants/password-policy.js";

import { passwordInputSchema, passwordSchema } from "../schemas/credentials.schema.js";

export async function hashPassword(password: string): Promise<string> {
  const validated = passwordSchema.parse(password);

  return argon2.hash(validated, {
    type: argon2.argon2id,
    memoryCost: PASSWORD_POLICY.memoryCost,
    timeCost: PASSWORD_POLICY.timeCost,
    parallelism: PASSWORD_POLICY.parallelism,
    hashLength: PASSWORD_POLICY.hashLength,
  });
}

export async function verifyPassword(password: string, encodedHash: string): Promise<boolean> {
  const parsed = passwordInputSchema.safeParse(password);

  if (!parsed.success) {
    return false;
  }

  const validFormat = /^\$argon2id\$v=19\$m=\d+,t=\d+,p=\d+\$[A-Za-z0-9+/]+\$[A-Za-z0-9+/]+$/;

  if (!validFormat.test(encodedHash)) {
    return false;
  }

  return argon2.verify(encodedHash, parsed.data);
}
