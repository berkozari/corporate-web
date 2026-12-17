import { createRequire } from "node:module";
import { test, expect } from "@playwright/test";
const require = createRequire(import.meta.url);
const axePath = require.resolve("axe-core/axe.min.js");
const admin = "http://127.0.0.1:4197";
const web = "http://127.0.0.1:3197";
// Deliberately scoped to stable, automatable structural/name rules. Not a WCAG certification.
const rules = [
  "label",
  "button-name",
  "html-has-lang",
  "html-lang-valid",
  "image-alt",
  "link-name",
  "aria-valid-attr-value",
  "aria-allowed-attr",
  "aria-required-attr",
  "aria-hidden-focus",
];

test("public EN/TR and login accessibility smoke", async ({ page, context }) => {
  if (!/^[a-f0-9-]{36}$/.test(process.env.CORP017_BROWSER_RUN ?? ""))
    throw new Error("Use the guarded pnpm test:e2e runner");
  await context.route("**/*", (route) =>
    [admin, web].includes(new URL(route.request().url()).origin) ? route.continue() : route.abort(),
  );
  for (const [url, locale] of [
    [`${web}/en`, "en"],
    [`${web}/tr`, "tr"],
    [`${admin}/login`, "en"],
  ]) {
    expect((await page.goto(url))?.status()).toBe(200);
    await expect(page.locator("html")).toHaveAttribute("lang", locale);
    if (url.startsWith(admin)) {
      await expect(page.getByRole("button", { name: "Sign in", exact: true })).toBeVisible();
      await page.getByLabel("Email address").focus();
      await expect(page.getByLabel("Email address")).toBeFocused();
      await page.keyboard.press("Tab");
      await expect(page.getByLabel("Password", { exact: true })).toBeFocused();
    } else {
      await expect(page.getByRole("main")).toBeVisible();
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    }
    await page.addScriptTag({ path: axePath });
    const violations = await page.evaluate(async (selectedRules) => {
      const result = await globalThis.axe.run(globalThis.document, {
        runOnly: { type: "rule", values: selectedRules },
      });
      return result.violations.map(({ id, impact, nodes }) => ({
        id,
        impact,
        count: nodes.length,
      }));
    }, rules);
    expect(violations, `Accessibility smoke: ${url}`).toEqual([]);
  }
});
