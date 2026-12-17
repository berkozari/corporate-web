import { randomUUID } from "node:crypto";
import { test, expect } from "@playwright/test";

const admin = "http://127.0.0.1:4197";
const web = "http://127.0.0.1:3197";
const run = process.env.CORP017_BROWSER_RUN;
const password = process.env.CORP017_BROWSER_PASSWORD;
const adminEmail = process.env.CORP017_BROWSER_ADMIN_EMAIL;
const authorEmail = process.env.CORP017_BROWSER_AUTHOR_EMAIL;

// List mode does not run hooks. Never execute this suite against arbitrary URLs.
test.beforeEach(async ({ context }) => {
  if (!run || !password || !adminEmail || !authorEmail || !/^[a-f0-9-]{36}$/.test(run)) {
    throw new Error("Use the guarded pnpm test:e2e runner");
  }
  await context.route("**/*", (route) => {
    const target = new URL(route.request().url());
    return [admin, web].includes(target.origin) ? route.continue() : route.abort();
  });
});

async function login(page, email = adminEmail) {
  await page.goto(`${admin}/login`);
  await page.getByLabel("Email address").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page).toHaveURL(`${admin}/`);
  await expect(page.getByRole("button", { name: "Account menu" })).toBeVisible();
}

async function assertHidden(page, locale, slug, marker) {
  const result = await page.goto(`${web}/${locale}/${slug}`);
  expect(result?.status()).toBe(404);
  await expect(page.getByText(marker, { exact: true })).toHaveCount(0);
}

async function confirm(page, button) {
  page.once("dialog", (dialog) => dialog.accept());
  await page.getByRole("button", { name: button, exact: true }).click();
}

test("anonymous protection, real login, refresh and logout", async ({ page }) => {
  await page.goto(`${admin}/pages`);
  await expect(page).toHaveURL(`${admin}/login`);
  await login(page);
  await page.goto(`${admin}/pages`);
  await expect(page.getByRole("heading", { name: "Pages", exact: true })).toBeVisible();
  await page.reload();
  await expect(page.getByRole("heading", { name: "Pages", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Account menu" }).click();
  await page.getByRole("menuitem", { name: "Sign out" }).click();
  await expect(page).toHaveURL(`${admin}/login`);
  await page.goto(`${admin}/pages`);
  await expect(page).toHaveURL(`${admin}/login`);
});

test("author is denied the protected CMS route", async ({ page }) => {
  await login(page, authorEmail);
  await page.goto(`${admin}/pages`);
  await expect(page.getByRole("heading", { name: "Access denied" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Create page" })).toHaveCount(0);
});

test("CMS revision with bilingual block, approval, publication and unpublishing", async ({
  page,
  browser,
}) => {
  const slug = `corp017-${run}`;
  const trSlug = `${slug}-tr`;
  const enTitle = `Browser EN ${run}`;
  const trTitle = `Browser TR ${run}`;
  const enBlock = `English block ${run}`;
  const trBlock = `Turkish block ${run}`;
  const publicContext = await browser.newContext({ serviceWorkers: "block" });
  await publicContext.route("**/*", (route) =>
    new URL(route.request().url()).origin === web ? route.continue() : route.abort(),
  );
  try {
    const publicPage = await publicContext.newPage();
    await login(page);
    await page.goto(`${admin}/pages`);
    await page.getByRole("button", { name: "Create page" }).click();
    await page.getByLabel("Title", { exact: true }).fill(enTitle);
    await page.getByLabel("Slug", { exact: true }).fill(slug);
    await page.getByLabel("Body", { exact: true }).fill(`Draft body ${run}`);
    await page.getByRole("button", { name: "Save draft" }).click();
    await expect(page.getByText("Draft saved.", { exact: true })).toBeVisible();
    await assertHidden(publicPage, "en", slug, enTitle);
    await page.getByRole("button", { name: "Open publishing workflow" }).click();
    await page.getByRole("button", { name: "Create working draft" }).click();
    await page.getByRole("button", { name: "Add Turkish translation" }).click();
    const tr = page.getByRole("group", { name: "Türkçe", exact: true });
    await tr.getByLabel("title", { exact: true }).fill(trTitle);
    await tr.getByLabel("slug", { exact: true }).fill(trSlug);
    await tr.getByLabel("body", { exact: true }).fill(`Türkçe içerik ${run}`);
    await page.getByLabel("New block type").selectOption("RICH_TEXT");
    await page.getByRole("button", { name: "Add block", exact: true }).click();
    const blocks = page.getByLabel("Revision blocks JSON");
    const value = JSON.parse(await blocks.inputValue());
    expect(value).toHaveLength(1);
    value[0].data = { sections: [{ kind: "PARAGRAPH", text: enBlock }] };
    value[0].translations = [
      {
        locale: "tr",
        schemaVersion: 1,
        data: { sections: [{ kind: "PARAGRAPH", text: trBlock }] },
      },
    ];
    await blocks.fill(JSON.stringify(value, null, 2));
    await page.getByRole("button", { name: "Save revision" }).click();
    await expect(page.getByRole("button", { name: "Submit for review" })).toBeEnabled();
    await assertHidden(publicPage, "tr", trSlug, trTitle);
    // The token travels in a POST body, never in a navigation URL.
    await page.getByRole("button", { name: "Create preview token" }).click();
    const issuedToken = page.getByLabel(/^Preview token \(/);
    await expect(issuedToken).toBeVisible();
    const token = await issuedToken.inputValue();
    await publicPage.goto(`${web}/en/preview/draft`);
    await publicPage.getByLabel("Preview token", { exact: true }).fill(token);
    await publicPage.getByRole("button", { name: "Preview", exact: true }).click();
    await expect(publicPage.getByRole("heading", { name: enTitle, exact: true })).toBeVisible();
    await expect(publicPage.getByText(enBlock, { exact: true })).toBeVisible();
    await expect(publicPage.getByLabel("Preview token", { exact: true })).toHaveValue("");
    await expect(publicPage).toHaveURL(`${web}/en/preview/draft`);
    await page.getByRole("button", { name: "Revoke token" }).click();
    await expect(issuedToken).toHaveCount(0);
    await publicPage.getByLabel("Preview token", { exact: true }).fill(token);
    await publicPage.getByRole("button", { name: "Preview", exact: true }).click();
    await expect(
      publicPage.getByRole("alert").filter({
        hasText: "Preview unavailable",
      }),
    ).toBeVisible();
    await expect(publicPage.getByText(enBlock, { exact: true })).toHaveCount(0);
    await page.getByRole("button", { name: "Submit for review" }).click();
    await page.getByRole("button", { name: "Approve", exact: true }).click();
    await confirm(page, "Publish now");
    await expect(page.getByText(/Public page: PUBLISHED/)).toBeVisible();
    expect((await publicPage.goto(`${web}/en/${slug}`))?.status()).toBe(200);
    await expect(publicPage.getByRole("heading", { name: enTitle, exact: true })).toBeVisible();
    await expect(publicPage.getByText(enBlock, { exact: true })).toBeVisible();
    await expect(publicPage.getByText(trBlock, { exact: true })).toHaveCount(0);
    expect((await publicPage.goto(`${web}/tr/${trSlug}`))?.status()).toBe(200);
    await expect(publicPage.getByRole("heading", { name: trTitle, exact: true })).toBeVisible();
    await expect(publicPage.getByText(trBlock, { exact: true })).toBeVisible();
    await expect(publicPage.getByText(enBlock, { exact: true })).toHaveCount(0);
    await assertHidden(publicPage, "tr", slug, enTitle);
    await publicPage.goto(`${web}/en/${slug}`);
    const media = await publicPage.evaluate(async (path) => {
      const result = await fetch(path, { cache: "no-store" });
      return { status: result.status, cacheControl: result.headers.get("cache-control") };
    }, `/api/public-media/en/${slug}/${randomUUID()}`);
    expect(media.status).toBe(404);
    expect(media.cacheControl).toContain("no-store");
    await page.getByLabel("Action note", { exact: true }).fill("Browser fixture unpublish");
    await confirm(page, "Unpublish");
    await expect(page.getByText(/Public page: DRAFT/)).toBeVisible();
    await assertHidden(publicPage, "en", slug, enTitle);
    await assertHidden(publicPage, "tr", trSlug, trTitle);
  } finally {
    await publicContext.close();
  }
});
