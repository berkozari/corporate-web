import assert from "node:assert/strict";
import { URL } from "node:url";
import { randomUUID } from "node:crypto";
import { env } from "../src/config/env.js";
import { prisma, disconnectDatabase } from "../src/lib/prisma.js";
import { SITE_LEGAL_CONSENT_KEY } from "@corporate-web/contracts";
import {
  readSiteLegalConsent,
  replaceSiteLegalConsentInTransaction,
} from "../src/modules/site-configuration/site-legal-consent.repository.js";
import {
  resolvePublicLegalInTransaction,
  resolvePublicSiteInTransaction,
} from "../src/modules/site-configuration/public-site.repository.js";
async function checkLegalParity(tx, locale, full) {
  assert.deepEqual(await resolvePublicLegalInTransaction(tx, locale), full.legal);
}
const rollback = new Error("intentional rollback");
let checks = 0;
const pass = (label) => {
  checks++;
  console.log(`[PUBLIC_SITE_DB] PASS: ${label}`);
};
try {
  const url = new URL(env.DATABASE_URL);
  assert.equal(
    process.env.SITE_PUBLIC_INTEGRATION_CONFIRMED,
    "true",
    "Explicit local database confirmation required",
  );
  assert.notEqual(env.NODE_ENV, "production");
  assert.ok(["localhost", "127.0.0.1", "[::1]"].includes(url.hostname), "Local database only");
  assert.equal(url.port, "5435", "Expected local database port");
  assert.ok(
    ["/corporate_web", "/corporate_web_test"].includes(url.pathname),
    "Unexpected database name",
  );
  try {
    await prisma.$transaction(
      async (tx) => {
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(13013, 8)`;
        const before = await readSiteLegalConsent(tx);
        const id = randomUUID();
        const slug = `legal-fixture-${id}`;
        const trSlug = `tr-${slug}`;
        await tx.page.create({
          data: { id, title: "Fixture policy", slug, body: "Fixture text", status: "DRAFT" },
        });
        const configuration = {
          pages: {
            privacyPolicy: id,
            cookiePolicy: id,
            termsOfUse: null,
            dataProtectionNotice: null,
          },
          availableCategories: { preferences: true, analytics: true, marketing: false },
        };
        const next = await replaceSiteLegalConsentInTransaction(tx, {
          expectedVersion: before.version,
          configuration,
        });
        assert.equal(next.version, before.version + 1);
        assert.deepEqual(await readSiteLegalConsent(tx), next);
        pass("versioned legal configuration");
        await assert.rejects(
          () =>
            replaceSiteLegalConsentInTransaction(tx, {
              expectedVersion: before.version,
              configuration,
            }),
          { code: "SITE_LEGAL_VERSION_CONFLICT" },
        );
        pass("stale version rejected");
        await assert.rejects(
          () =>
            replaceSiteLegalConsentInTransaction(tx, {
              expectedVersion: next.version,
              configuration: {
                ...configuration,
                pages: { ...configuration.pages, privacyPolicy: randomUUID() },
              },
            }),
          { code: "NOT_FOUND" },
        );
        assert.deepEqual(await readSiteLegalConsent(tx), next);
        pass("missing page rejected atomically");
        const draft = await resolvePublicSiteInTransaction(tx, "en");
        await checkLegalParity(tx, "en", draft);
        assert.deepEqual(draft.legal.links, []);
        assert.equal(draft.legal.availableCategories.analytics, false);
        pass("draft legal pages hidden, optional consent off");
        await tx.page.update({
          where: { id },
          data: { status: "PUBLISHED", publishedAt: new Date() },
        });
        const en = await resolvePublicSiteInTransaction(tx, "en");
        await checkLegalParity(tx, "en", en);
        const missingTr = await resolvePublicSiteInTransaction(tx, "tr");
        await checkLegalParity(tx, "tr", missingTr);
        assert.equal(en.legal.links.length, 2);
        assert.ok(en.legal.links.every((link) => link.href === `/en/${slug}`));
        assert.equal(en.legal.availableCategories.analytics, true);
        assert.deepEqual(missingTr.legal.links, []);
        assert.equal(missingTr.legal.availableCategories.analytics, false);
        pass("published EN only; no TR fallback");
        await tx.pageTranslation.create({
          data: {
            pageId: id,
            locale: "tr",
            title: "Deneme politika",
            slug: trSlug,
            body: "Deneme metni",
          },
        });
        const tr = await resolvePublicSiteInTransaction(tx, "tr");
        await checkLegalParity(tx, "tr", tr);
        const en2 = await resolvePublicSiteInTransaction(tx, "en");
        await checkLegalParity(tx, "en", en2);
        assert.ok(tr.legal.links.every((link) => link.href === `/tr/${trSlug}`));
        assert.equal(tr.legal.links.length, 2);
        assert.equal(tr.legal.policyVersion, en2.legal.policyVersion);
        assert.notEqual(en.legal.policyVersion, en2.legal.policyVersion);
        pass("translation and policy identity change");
        await tx.page.update({ where: { id }, data: { status: "DRAFT", publishedAt: null } });
        const unpublished = await resolvePublicSiteInTransaction(tx, "tr");
        await checkLegalParity(tx, "tr", unpublished);
        assert.deepEqual(unpublished.legal.links, []);
        assert.equal(unpublished.legal.availableCategories.analytics, false);
        assert.notEqual(unpublished.legal.policyVersion, tr.legal.policyVersion);
        pass("unpublish invalidates policy and hides links");
        assert.equal(
          (await tx.systemSetting.findUniqueOrThrow({ where: { key: SITE_LEGAL_CONSENT_KEY } }))
            .isPublic,
          false,
        );
        pass("private legal storage");
        throw rollback;
      },
      { isolationLevel: "ReadCommitted", timeout: 30000 },
    );
  } catch (error) {
    if (error !== rollback) throw error;
  }
  assert.equal(checks, 8);
  console.log("[PUBLIC_SITE_DB] Fixture transaction rolled back");
  console.log(`[PUBLIC_SITE_DB] PASS: ${checks}/8 checks`);
} finally {
  await disconnectDatabase();
}
