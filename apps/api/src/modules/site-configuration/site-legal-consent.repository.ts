import {
  SITE_LEGAL_CONSENT_KEY,
  siteLegalConsentStateSchema,
  replaceSiteLegalConsentSchema,
  type SiteLegalConsentState,
} from "@corporate-web/contracts";
import type { PrismaClient, Prisma } from "../../generated/prisma/client.js";
import { AppError } from "../../utils/app-error.js";
export async function readSiteLegalConsent(
  db: Pick<PrismaClient, "systemSetting">,
): Promise<SiteLegalConsentState> {
  const row = await db.systemSetting.findUnique({ where: { key: SITE_LEGAL_CONSENT_KEY } });
  if (!row) return { version: 0, configuration: null };
  const parsed = siteLegalConsentStateSchema.safeParse(row.value);
  if (!parsed.success || row.isPublic || parsed.data.version === 0)
    throw new AppError("Legal configuration unavailable", 503, "SERVICE_UNAVAILABLE");
  return parsed.data;
}
export async function replaceSiteLegalConsentInTransaction(
  tx: Prisma.TransactionClient,
  input: unknown,
): Promise<SiteLegalConsentState> {
  const command = replaceSiteLegalConsentSchema.parse(input);
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(13013, 8)`;
  const current = await readSiteLegalConsent(tx);
  if (current.version !== command.expectedVersion)
    throw new AppError("Legal configuration changed; reload", 409, "SITE_LEGAL_VERSION_CONFLICT");
  const ids = [
    ...new Set(
      Object.values(command.configuration.pages).flatMap((id) => (id ? [id.toLowerCase()] : [])),
    ),
  ].sort();
  for (const id of ids) {
    const rows = await tx.$queryRaw<
      { id: string }[]
    >`SELECT id FROM pages WHERE id = ${id}::uuid FOR SHARE`;
    if (!rows.length) throw new AppError("Legal page not found", 404, "NOT_FOUND");
  }
  const state = { version: current.version + 1, configuration: command.configuration };
  await tx.systemSetting.upsert({
    where: { key: SITE_LEGAL_CONSENT_KEY },
    create: {
      key: SITE_LEGAL_CONSENT_KEY,
      value: state,
      group: "GENERAL",
      isPublic: false,
      description: "Managed legal and consent configuration",
    },
    update: { value: state, isPublic: false },
  });
  return state;
}
export function replaceSiteLegalConsent(db: PrismaClient, input: unknown) {
  return db.$transaction((tx) => replaceSiteLegalConsentInTransaction(tx, input), {
    isolationLevel: "ReadCommitted",
  });
}
