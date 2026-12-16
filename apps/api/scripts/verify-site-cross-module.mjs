import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { URL } from "node:url";
import { createSiteConsentRecord, resolveSiteConsent } from "@corporate-web/contracts";
import { env } from "../src/config/env.js";
import { prisma, disconnectDatabase } from "../src/lib/prisma.js";
import { replaceSiteConfigurationInTransaction } from "../src/modules/site-configuration/site-configuration.repository.js";
import { replaceSiteLegalConsentInTransaction } from "../src/modules/site-configuration/site-legal-consent.repository.js";
import { resolvePublicSiteInTransaction } from "../src/modules/site-configuration/public-site.repository.js";

// This fixture is committed ONLY in the dedicated disposable GitHub-hosted CI job.
// It deliberately cannot be used to overwrite an existing developer's configuration.
const keys = ["site.configuration", "site.legalConsent"];
let checks = 0;
function pass(label) {
  checks += 1;
  console.log(`[CORP_013_CROSS] PASS: ${label}`);
}
try {
  assert.equal(process.env.CI, "true");
  assert.equal(process.env.GITHUB_ACTIONS, "true");
  assert.equal(process.env.SITE_CI_FIXTURE_CONFIRMED, "true");
  assert.notEqual(env.NODE_ENV, "production");
  const url = new URL(env.DATABASE_URL);
  assert.ok(["localhost", "127.0.0.1", "[::1]"].includes(url.hostname));
  assert.equal(url.port, "5435");
  assert.ok(["/corporate_web", "/corporate_web_test"].includes(url.pathname));
  await prisma.$transaction(
    async (tx) => {
      assert.equal(await tx.menu.count(), 0, "Fresh isolated database required (menus)");
      assert.equal(await tx.page.count(), 0, "Fresh isolated database required (pages)");
      assert.equal(
        await tx.systemSetting.count({ where: { key: { in: keys } } }),
        0,
        "Fresh isolated database required (managed settings)",
      );
      const empty = await resolvePublicSiteInTransaction(tx, "en");
      assert.equal(empty.settings, null);
      assert.equal(empty.legal, null);
      assert.equal(empty.menus.HEADER.length, 4);
      pass("unconfigured site retains safe default header");
      const privacy = randomUUID();
      const cookie = randomUUID();
      const group = randomUUID();
      const child = randomUUID();
      const enOnly = randomUUID();
      for (const [id, slug, title, trSlug, trTitle] of [
        [
          privacy,
          "corp-013-fixture-privacy",
          "Fixture privacy",
          "corp-013-fixture-gizlilik",
          "Deneme gizlilik",
        ],
        [
          cookie,
          "corp-013-fixture-cookie",
          "Fixture cookie",
          "corp-013-fixture-cerez",
          "Deneme çerez",
        ],
      ]) {
        await tx.page.create({
          data: { id, slug, title, body: "Synthetic CI content", status: "DRAFT" },
        });
        await tx.pageTranslation.create({
          data: {
            pageId: id,
            locale: "tr",
            slug: trSlug,
            title: trTitle,
            body: "Sentetik CI içeriği",
          },
        });
      }
      await replaceSiteConfigurationInTransaction(tx, {
        expectedVersion: 0,
        configuration: {
          general: {
            siteName: { en: "CORP-013 fixture EN", tr: "CORP-013 fixture TR" },
            description: { en: "Synthetic site", tr: "Sentetik site" },
          },
          branding: {
            logoMediaId: null,
            faviconMediaId: null,
            theme: "dark",
            primaryColor: "#2563EB",
          },
          company: {
            legalName: "CI Fixture Company",
            email: null,
            phone: null,
            address: null,
            socialLinks: [],
          },
        },
      });
      await replaceSiteLegalConsentInTransaction(tx, {
        expectedVersion: 0,
        configuration: {
          pages: {
            privacyPolicy: privacy,
            cookiePolicy: cookie,
            termsOfUse: null,
            dataProtectionNotice: null,
          },
          availableCategories: { preferences: true, analytics: true, marketing: false },
        },
      });
      const header = await tx.menu.create({
        data: { location: "HEADER", name: "CI Header", isEnabled: true, version: 1 },
      });
      await tx.menuItem.create({
        data: {
          id: group,
          menuId: header.id,
          targetType: "GROUP",
          label: "CI legal group",
          position: 0,
        },
      });
      await tx.menuItem.create({
        data: {
          id: child,
          menuId: header.id,
          parentId: group,
          targetType: "PAGE",
          pageId: privacy,
          label: "CI privacy",
          position: 0,
        },
      });
      await tx.menuItem.create({
        data: {
          id: enOnly,
          menuId: header.id,
          targetType: "ROUTE",
          routeKey: "blog",
          label: "CI English only",
          position: 1,
        },
      });
      await tx.menuItemTranslation.createMany({
        data: [
          { menuItemId: group, locale: "tr", label: "CI hukuk grubu" },
          { menuItemId: child, locale: "tr", label: "CI gizlilik" },
        ],
      });
      const draft = await resolvePublicSiteInTransaction(tx, "en");
      assert.deepEqual(
        draft.menus.HEADER.map((item) => item.id),
        [enOnly],
      );
      assert.deepEqual(draft.legal.links, []);
      assert.deepEqual(draft.legal.availableCategories, {
        preferences: false,
        analytics: false,
        marketing: false,
      });
      pass("draft page and empty group hidden; optional consent off");
      await tx.page.updateMany({
        where: { id: { in: [privacy, cookie] } },
        data: { status: "PUBLISHED", publishedAt: new Date() },
      });
      const en = await resolvePublicSiteInTransaction(tx, "en");
      const tr = await resolvePublicSiteInTransaction(tx, "tr");
      assert.deepEqual(
        en.menus.HEADER.map((item) => item.id),
        [group, child, enOnly],
      );
      assert.deepEqual(
        tr.menus.HEADER.map((item) => item.id),
        [group, child],
      );
      assert.equal(
        en.menus.HEADER.find((item) => item.id === child).href,
        "/en/corp-013-fixture-privacy",
      );
      assert.equal(
        tr.menus.HEADER.find((item) => item.id === child).href,
        "/tr/corp-013-fixture-gizlilik",
      );
      pass("published nested navigation and strict locale projection");
      assert.equal(en.settings.siteName, "CORP-013 fixture EN");
      assert.equal(tr.settings.siteName, "CORP-013 fixture TR");
      assert.deepEqual(en.settings.branding, {
        theme: "dark",
        primaryColor: "#2563EB",
        hasLogo: false,
        hasFavicon: false,
      });
      assert.equal(en.legal.policyVersion, tr.legal.policyVersion);
      assert.equal(tr.legal.links.length, 2);
      assert.deepEqual(en.legal.availableCategories, {
        preferences: true,
        analytics: true,
        marketing: false,
      });
      pass("branding, legal and company projected together");
      const now = Date.now();
      const consent = createSiteConsentRecord(
        en.legal.policyVersion,
        { preferences: true, analytics: true, marketing: true },
        en.legal.availableCategories,
        now,
      );
      assert.equal(
        resolveSiteConsent(consent, tr.legal.policyVersion, tr.legal.availableCategories, now)
          .requiresChoice,
        false,
      );
      assert.equal(consent.marketing, false);
      pass("consent persists across locales; disabled category cannot be granted");
      await tx.page.update({
        where: { id: privacy },
        data: { body: "Synthetic changed policy", publishedAt: new Date(now + 1000) },
      });
      const changed = await resolvePublicSiteInTransaction(tx, "en");
      assert.notEqual(changed.legal.policyVersion, en.legal.policyVersion);
      assert.equal(
        resolveSiteConsent(
          consent,
          changed.legal.policyVersion,
          changed.legal.availableCategories,
          now + 1000,
        ).requiresChoice,
        true,
      );
      pass("published content change invalidates prior consent");
      await tx.page.update({
        where: { id: privacy },
        data: { status: "DRAFT", publishedAt: null },
      });
      const hidden = await resolvePublicSiteInTransaction(tx, "tr");
      assert.deepEqual(hidden.menus.HEADER, []);
      assert.equal(hidden.legal.links.length, 1);
      assert.equal(hidden.legal.availableCategories.analytics, false);
      pass("unpublish hides page, empty group and optional consent");
      await tx.page.update({
        where: { id: privacy },
        data: { status: "PUBLISHED", publishedAt: new Date() },
      });
      const final = await resolvePublicSiteInTransaction(tx, "tr");
      assert.equal(final.menus.HEADER.length, 2);
      assert.equal(final.legal.links.length, 2);
      assert.equal(final.legal.availableCategories.analytics, true);
      assert.equal(
        await tx.systemSetting.count({ where: { key: { in: keys }, isPublic: false } }),
        2,
      );
      pass("republish restores public links; managed settings remain private");
      assert.equal(checks, 8);
    },
    { isolationLevel: "ReadCommitted", timeout: 30000 },
  );
  console.log(
    `[CORP_013_CROSS] PASS: ${checks}/8 checks; disposable CI fixtures ready for HTTP E2E`,
  );
} finally {
  await disconnectDatabase();
}
