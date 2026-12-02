import type { Prisma, PrismaClient } from "../../src/generated/prisma/client.js";

import { SettingGroup } from "../../src/generated/prisma/client.js";

export const systemSettingsSeed = [
  {
    key: "site.name",
    value: "Corporate Web",
    group: SettingGroup.GENERAL,
    description: "Default website name",
    isPublic: false,
  },
  {
    key: "site.defaultLocale",
    value: "tr",
    group: SettingGroup.GENERAL,
    description: "Default website locale",
    isPublic: false,
  },
  {
    key: "site.supportedLocales",
    value: ["tr", "en"],
    group: SettingGroup.GENERAL,
    description: "Supported website locales",
    isPublic: false,
  },
  {
    key: "seo.defaultTitle",
    value: "Corporate Web",
    group: SettingGroup.SEO,
    description: "Default SEO title",
    isPublic: false,
  },
  {
    key: "seo.defaultDescription",
    value: "Corporate website",
    group: SettingGroup.SEO,
    description: "Default SEO description",
    isPublic: false,
  },
  {
    key: "maintenance.enabled",
    value: false,
    group: SettingGroup.SYSTEM,
    description: "Website maintenance mode",
    isPublic: false,
  },
  {
    key: "contact.email",
    value: "info@example.com",
    group: SettingGroup.CONTACT,
    description: "Default contact email",
    isPublic: false,
  },
] satisfies Prisma.SystemSettingCreateManyInput[];

export async function seedSystemSettings(client: PrismaClient): Promise<number> {
  const result = await client.systemSetting.createMany({
    data: systemSettingsSeed,
    skipDuplicates: true,
  });

  return result.count;
}
