import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { test } from "node:test";
import { SITE_LOCALES } from "@corporate-web/contracts";

const directory = new URL("../../messages/", import.meta.url);

function readMessages(locale) {
  return JSON.parse(readFileSync(new URL(`${locale}.json`, directory), "utf8"));
}

function flattenMessages(messages, prefix = "") {
  return Object.entries(messages).flatMap(([key, value]) => {
    const path = prefix ? `${prefix}.${key}` : key;

    if (typeof value === "string") {
      return [[path, value]];
    }

    assert.ok(
      value !== null && typeof value === "object" && !Array.isArray(value),
      `Invalid message value: ${path}`,
    );

    assert.ok(Object.keys(value).length > 0, `Empty namespace: ${path}`);

    return flattenMessages(value, path);
  });
}

test("every supported locale has exactly one message catalog", () => {
  const actual = readdirSync(directory)
    .filter((file) => file.endsWith(".json"))
    .sort();

  const expected = SITE_LOCALES.map((locale) => `${locale}.json`).sort();

  assert.deepEqual(actual, expected);
});

test("English and Turkish have identical translation keys", () => {
  const en = flattenMessages(readMessages("en"));
  const tr = flattenMessages(readMessages("tr"));

  assert.deepEqual(en.map(([key]) => key).sort(), tr.map(([key]) => key).sort());
});

test("all translations contain non-empty strings", () => {
  for (const locale of SITE_LOCALES) {
    const messages = flattenMessages(readMessages(locale));

    assert.ok(messages.length > 0);

    for (const [key, value] of messages) {
      assert.ok(value.trim().length > 0, `Missing translation: ${locale}:${key}`);
    }
  }
});

test("home page has distinct English and Turkish messages", () => {
  const en = readMessages("en");
  const tr = readMessages("tr");

  assert.equal(en.HomePage.title, "Welcome to our website");
  assert.equal(tr.HomePage.title, "Web sitemize hoş geldiniz");
  assert.notEqual(en.HomePage.description, tr.HomePage.description);
});
