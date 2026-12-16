import {
  SITE_CONFIGURATION_KEY,
  siteConfigurationStateSchema,
  replaceSiteConfigurationSchema,
  type ReplaceSiteConfiguration,
  type SiteConfigurationState,
} from "@corporate-web/contracts";
import type { Prisma, PrismaClient } from "../../generated/prisma/client.js";
import { AppError } from "../../utils/app-error.js";
import { attachMediaReference, detachMediaReference } from "../media/media-deletion.js";

const owners = {
  logoMediaId: "site:configuration:logo",
  faviconMediaId: "site:configuration:favicon",
} as const;
const fields = ["logoMediaId", "faviconMediaId"] as const;
export async function readSiteConfiguration(
  db: Pick<PrismaClient, "systemSetting">,
): Promise<SiteConfigurationState> {
  const row = await db.systemSetting.findUnique({ where: { key: SITE_CONFIGURATION_KEY } });
  if (!row) return { version: 0, configuration: null };
  const parsed = siteConfigurationStateSchema.safeParse(row.value);
  if (!parsed.success || row.isPublic || parsed.data.version === 0)
    throw new AppError("Site configuration unavailable", 503, "SERVICE_UNAVAILABLE");
  return parsed.data;
}
// All writers take the same transaction-scoped lock, including first creation.
export async function replaceSiteConfigurationInTransaction(
  tx: Prisma.TransactionClient,
  input: ReplaceSiteConfiguration,
): Promise<SiteConfigurationState> {
  const command = replaceSiteConfigurationSchema.parse(input);
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(13013, 5)`;
  const current = await readSiteConfiguration(tx);
  if (current.version !== command.expectedVersion)
    throw new AppError(
      "Site configuration changed; reload",
      409,
      "SITE_CONFIGURATION_VERSION_CONFLICT",
    );
  const configuration = {
    ...command.configuration,
    branding: { ...command.configuration.branding },
  };
  for (const field of fields)
    configuration.branding[field] = configuration.branding[field]?.toLowerCase() ?? null;
  const refs = await tx.mediaReference.findMany({
    where: { ownerKey: { in: Object.values(owners) } },
    select: { ownerKey: true, mediaAssetId: true },
  });
  // Lock all affected assets in one deterministic order, matching deletion's row lock.
  const ids = new Set(refs.map((r) => r.mediaAssetId));
  for (const field of fields) {
    const id = configuration.branding[field];
    if (id) ids.add(id);
  }
  for (const id of [...ids].sort())
    await tx.$queryRaw`SELECT id FROM media_assets WHERE id = ${id}::uuid FOR UPDATE`;
  for (const field of fields) {
    const id = configuration.branding[field];
    if (!id) continue;
    const asset = await tx.mediaAsset.findUnique({
      where: { id },
      select: { status: true, kind: true },
    });
    if (!asset) throw new AppError("Media asset not found", 404, "NOT_FOUND");
    if (asset.status !== "READY" || asset.kind !== "IMAGE")
      throw new AppError("Only ready images can be selected", 409, "MEDIA_STATE_CONFLICT");
  }
  for (const field of fields) {
    const owner = owners[field];
    const id = configuration.branding[field];
    for (const ref of refs.filter((r) => r.ownerKey === owner && r.mediaAssetId !== id))
      await detachMediaReference(tx, ref.mediaAssetId, owner);
    if (id) await attachMediaReference(tx, id, owner);
  }
  const state = { version: current.version + 1, configuration };
  await tx.systemSetting.upsert({
    where: { key: SITE_CONFIGURATION_KEY },
    create: {
      key: SITE_CONFIGURATION_KEY,
      value: state,
      group: "GENERAL",
      isPublic: false,
      description: "Managed site configuration",
    },
    update: { value: state, isPublic: false },
  });
  return state;
}
export function replaceSiteConfiguration(db: PrismaClient, input: ReplaceSiteConfiguration) {
  return db.$transaction((tx) => replaceSiteConfigurationInTransaction(tx, input), {
    isolationLevel: "ReadCommitted",
  });
}
