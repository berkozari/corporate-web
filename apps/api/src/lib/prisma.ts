import { PrismaPg } from "@prisma/adapter-pg";

import { databaseConfig } from "../config/database.js";
import { PrismaClient } from "../generated/prisma/client.js";

const adapter = new PrismaPg({
  connectionString: databaseConfig.connectionString,
  ...databaseConfig.pool,
});

export const prisma = new PrismaClient({
  adapter,
});

export async function connectDatabase(): Promise<void> {
  await prisma.$connect();

  await prisma.$queryRaw`SELECT 1`;
}

export async function disconnectDatabase(): Promise<void> {
  await prisma.$disconnect();
}

export async function checkDatabaseConnection(): Promise<boolean> {
  try {
    const result = await prisma.$queryRaw<Array<{ value: number }>>`SELECT 1 AS value`;

    return result[0]?.value === 1;
  } catch {
    return false;
  }
}
