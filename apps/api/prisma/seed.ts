import { connectDatabase, disconnectDatabase, prisma } from "../src/lib/prisma.js";

import { seedSystemSettings, systemSettingsSeed } from "./seeds/system-settings.seed.js";

try {
  await connectDatabase();

  console.log("[SEED] Database connection established");

  const inserted = await seedSystemSettings(prisma);

  console.log(`[SEED] System settings inserted: ${inserted}`);

  console.log(`[SEED] System settings already present: ${systemSettingsSeed.length - inserted}`);

  console.log("[SEED] PASS");
} catch (error) {
  console.error("[SEED] FAIL:", {
    name: error instanceof Error ? error.name : "UnknownError",
    code: error instanceof Error && "code" in error ? error.code : "UNKNOWN",
  });

  process.exitCode = 1;
} finally {
  try {
    await disconnectDatabase();
    console.log("[SEED] Database connection closed");
  } catch {
    console.error("[SEED] Database disconnection failed");
    process.exitCode = 1;
  }
}
