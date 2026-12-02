import type { Prisma } from "../generated/prisma/client.js";

import { prisma } from "./prisma.js";

export type TransactionClient = Prisma.TransactionClient;

export async function withTransaction<T>(
  callback: (client: TransactionClient) => Promise<T>,
): Promise<T> {
  return prisma.$transaction(callback, {
    maxWait: 5000,
    timeout: 10000,
  });
}
