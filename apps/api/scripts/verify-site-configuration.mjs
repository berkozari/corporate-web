import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { SITE_CONFIGURATION_KEY } from "@corporate-web/contracts";
import { prisma, disconnectDatabase } from "../src/lib/prisma.js";
import { createMediaIdentity } from "../src/modules/media/media-domain.js";
import {
  readSiteConfiguration,
  replaceSiteConfigurationInTransaction,
} from "../src/modules/site-configuration/site-configuration.repository.js";
const rollback = new Error("intentional rollback");
const configuration = {
  general: { siteName: { en: "Fixture", tr: "Deneme" }, description: null },
  branding: { logoMediaId: null, faviconMediaId: null, theme: "system", primaryColor: null },
  company: { legalName: null, email: null, phone: null, address: null, socialLinks: [] },
};
let checks = 0;
const pass = (label) => {
  checks++;
  console.log(`[SITE_CONFIG_DB] PASS: ${label}`);
};
try {
  if (process.env.SITE_CONFIG_INTEGRATION_CONFIRMED !== "true")
    throw new Error(
      "Confirm local development database with SITE_CONFIG_INTEGRATION_CONFIRMED=true",
    );
  try {
    await prisma.$transaction(
      async (tx) => {
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(13013, 5)`;
        const before = await readSiteConfiguration(tx);
        const id = randomUUID();
        const pending = randomUUID();
        for (const [assetId, status] of [
          [id, "READY"],
          [pending, "PENDING_UPLOAD"],
        ]) {
          const identity = createMediaIdentity(assetId);
          await tx.mediaAsset.create({
            data: {
              id: assetId,
              originalFilename: "fixture.png",
              uploadKey: identity.uploadKey,
              storageKey: identity.storageKey,
              kind: "IMAGE",
              status,
              expectedMimeType: "image/png",
              expectedSizeBytes: 1n,
              uploadExpiresAt: new Date(Date.now() + 60000),
              ...(status === "READY"
                ? {
                    mimeType: "image/png",
                    sizeBytes: 1n,
                    checksumSha256: "a".repeat(64),
                    width: 1,
                    height: 1,
                  }
                : {}),
            },
          });
        }
        const next = await replaceSiteConfigurationInTransaction(tx, {
          expectedVersion: before.version,
          configuration: {
            ...configuration,
            branding: { ...configuration.branding, logoMediaId: id, faviconMediaId: id },
          },
        });
        assert.equal(next.version, before.version + 1);
        assert.deepEqual(await readSiteConfiguration(tx), next);
        pass("version and bilingual configuration");
        assert.equal(await tx.mediaReference.count({ where: { mediaAssetId: id } }), 2);
        pass("two branding references for one image");
        await assert.rejects(
          () =>
            replaceSiteConfigurationInTransaction(tx, {
              expectedVersion: before.version,
              configuration,
            }),
          { code: "SITE_CONFIGURATION_VERSION_CONFLICT" },
        );
        pass("stale version rejected");
        await assert.rejects(
          () =>
            replaceSiteConfigurationInTransaction(tx, {
              expectedVersion: next.version,
              configuration: {
                ...configuration,
                branding: { ...configuration.branding, logoMediaId: pending },
              },
            }),
          { code: "MEDIA_STATE_CONFLICT" },
        );
        assert.deepEqual(await readSiteConfiguration(tx), next);
        assert.equal(await tx.mediaReference.count({ where: { mediaAssetId: id } }), 2);
        pass("pending media rejected without state change");
        await assert.rejects(
          () =>
            replaceSiteConfigurationInTransaction(tx, {
              expectedVersion: next.version,
              configuration: {
                ...configuration,
                branding: { ...configuration.branding, logoMediaId: randomUUID() },
              },
            }),
          { code: "NOT_FOUND" },
        );
        pass("missing media rejected");
        const last = await replaceSiteConfigurationInTransaction(tx, {
          expectedVersion: next.version,
          configuration,
        });
        assert.equal(last.version, next.version + 1);
        assert.equal(await tx.mediaReference.count({ where: { mediaAssetId: id } }), 0);
        pass("detach both references");
        assert.equal(
          (await tx.systemSetting.findUniqueOrThrow({ where: { key: SITE_CONFIGURATION_KEY } }))
            .isPublic,
          false,
        );
        pass("private storage");
        throw rollback;
      },
      { isolationLevel: "ReadCommitted", timeout: 30000 },
    );
  } catch (error) {
    if (error !== rollback) throw error;
  }
  console.log("[SITE_CONFIG_DB] Fixture transaction rolled back");
  console.log(`[SITE_CONFIG_DB] PASS: ${checks}/7 checks`);
} finally {
  await disconnectDatabase();
}
