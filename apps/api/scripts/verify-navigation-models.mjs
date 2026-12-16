import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import pg from "pg";
import { env } from "../src/config/env.js";

const url = new URL(env.DATABASE_URL);
assert.notEqual(env.NODE_ENV, "production");
assert.ok(["localhost", "127.0.0.1", "[::1]"].includes(url.hostname));
assert.equal(url.port, "5435");
assert.ok(["/corporate_web", "/corporate_web_test"].includes(url.pathname));

const db = new pg.Client({
  connectionString: env.DATABASE_URL,
  connectionTimeoutMillis: 10000,
  statement_timeout: 15000,
});
let checks = 0;
let inTransaction = false;

function pass(label) {
  checks += 1;
  console.log("[NAVIGATION_DB] PASS: " + label);
}

async function rejectsSql(text, params, code, constraint) {
  await db.query("SAVEPOINT navigation_invalid");
  try {
    await assert.rejects(
      db.query(text, params),
      (error) => error.code === code && error.constraint === constraint,
    );
  } finally {
    await db.query("ROLLBACK TO SAVEPOINT navigation_invalid");
    await db.query("RELEASE SAVEPOINT navigation_invalid");
  }
}

const insertMenu =
  "INSERT INTO menus (id, location, name, updated_at) VALUES ($1, $2, $3, now()) RETURNING is_enabled, version";
const insertItem =
  "INSERT INTO menu_items (id, menu_id, parent_id, target_type, label, page_id, route_key, external_url, position, updated_at) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,now())";
const insertTranslation =
  "INSERT INTO menu_item_translations (menu_item_id, locale, label, updated_at) VALUES ($1,$2,$3,now())";
const item = (
  id,
  menu,
  parent = null,
  target = "GROUP",
  page = null,
  route = null,
  external = null,
  position = 0,
) => [id, menu, parent, target, "Fixture", page, route, external, position];

try {
  await db.connect();
  await db.query("BEGIN");
  inTransaction = true;
  await db.query("SET LOCAL lock_timeout = '5s'");
  // This foundation smoke requires two unused slots. Never touch existing menus.
  const used = (await db.query("SELECT location FROM menus")).rows.map((row) => row.location);
  const available = ["HEADER", "FOOTER", "UTILITY"].filter((location) => !used.includes(location));
  assert.ok(
    available.length >= 2,
    "Two unused menu locations required; use a fresh local test database",
  );

  const menuA = randomUUID(),
    menuB = randomUUID(),
    root = randomUUID(),
    leaf = randomUUID(),
    page = randomUUID(),
    pageItem = randomUUID(),
    routeItem = randomUUID();
  const created = await db.query(insertMenu, [menuA, available[0], "Fixture A"]);
  await db.query(insertMenu, [menuB, available[1], "Fixture B"]);
  assert.deepEqual(created.rows[0], { is_enabled: false, version: 0 });
  pass("menu defaults");

  await rejectsSql(
    insertMenu,
    [randomUUID(), available[0], "Duplicate"],
    "23505",
    "uq_menus_location",
  );
  pass("unique menu location");

  await db.query("INSERT INTO pages (id,title,slug,updated_at) VALUES ($1,$2,$3,now())", [
    page,
    "Navigation fixture",
    "navigation-fixture-" + page,
  ]);
  await db.query(insertItem, item(root, menuA));
  await db.query(
    insertItem,
    item(leaf, menuA, root, "EXTERNAL", null, null, "https://example.invalid", 0),
  );
  await db.query(insertItem, item(pageItem, menuA, root, "PAGE", page, null, null, 1));
  await db.query(insertItem, item(routeItem, menuA, root, "ROUTE", null, "blog", null, 2));
  const children = await db.query(
    "SELECT id FROM menu_items WHERE menu_id=$1 AND parent_id=$2 ORDER BY position,id",
    [menuA, root],
  );
  assert.deepEqual(
    children.rows.map((row) => row.id),
    [leaf, pageItem, routeItem],
  );
  pass("nested items and four target types");

  await rejectsSql(insertItem, item(randomUUID(), menuB, root), "23503", "fk_menu_items_parent");
  pass("cross-menu parent rejected");

  const self = randomUUID();
  await rejectsSql(insertItem, item(self, menuA, self), "23514", "ck_menu_items_no_self_parent");
  pass("self-parent rejected");

  await rejectsSql(
    insertItem,
    item(randomUUID(), menuA, null, "PAGE"),
    "23514",
    "ck_menu_items_target",
  );
  await rejectsSql(
    insertItem,
    item(randomUUID(), menuA, null, "EXTERNAL", null, null, "javascript:alert(1)"),
    "23514",
    "ck_menu_items_target",
  );
  await rejectsSql(
    insertItem,
    item(randomUUID(), menuA, null, "ROUTE", null, "/blog"),
    "23514",
    "ck_menu_items_target",
  );
  await rejectsSql(
    insertItem,
    item(randomUUID(), menuA, null, "GROUP", page),
    "23514",
    "ck_menu_items_target",
  );
  pass("target shape rejected when invalid");

  await rejectsSql(
    insertItem,
    item(randomUUID(), menuA, null, "GROUP", null, null, null, -1),
    "23514",
    "ck_menu_items_position",
  );
  await rejectsSql(
    "UPDATE menu_items SET open_in_new_tab=true WHERE id=$1",
    [root],
    "23514",
    "ck_menu_items_new_tab",
  );
  pass("position and new-tab constraints");

  await db.query(insertTranslation, [leaf, "tr", "Test bağlantısı"]);
  await rejectsSql(
    insertTranslation,
    [leaf, "tr", "Duplicate"],
    "23505",
    "menu_item_translations_pkey",
  );
  await rejectsSql(
    insertTranslation,
    [leaf, "en", "English"],
    "23514",
    "ck_menu_item_translations_locale",
  );
  pass("translation uniqueness and locale policy");

  await rejectsSql("DELETE FROM menu_items WHERE id=$1", [root], "23503", "fk_menu_items_parent");
  await rejectsSql("DELETE FROM menus WHERE id=$1", [menuA], "23503", "fk_menu_items_menu");
  pass("parent and menu deletion restricted");

  await rejectsSql("DELETE FROM pages WHERE id=$1", [page], "23503", "fk_menu_items_page");
  pass("linked CMS page deletion restricted");

  await db.query("DELETE FROM menu_items WHERE id=$1", [leaf]);
  const translations = await db.query(
    "SELECT count(*)::int AS count FROM menu_item_translations WHERE menu_item_id=$1",
    [leaf],
  );
  assert.equal(translations.rows[0].count, 0);
  pass("translation cascade");

  const key = "site.fixture." + randomUUID();
  const value = { en: "Fixture", tr: "Örnek" };
  const settings = await db.query(
    "INSERT INTO system_settings (key,value,updated_at) VALUES ($1,$2::jsonb,now()) RETURNING value,is_public",
    [key, JSON.stringify(value)],
  );
  assert.deepEqual(settings.rows[0], { value, is_public: false });
  pass("existing settings JSON and private default");

  assert.equal(checks, 12);
} catch (error) {
  console.error("[NAVIGATION_DB] FAIL", error instanceof Error ? error.message : "Unknown error");
  process.exitCode = 1;
} finally {
  try {
    if (inTransaction) {
      await db.query("ROLLBACK");
      console.log("[NAVIGATION_DB] Fixture transaction rolled back");
    }
  } finally {
    await db.end();
  }
}
if (!process.exitCode) console.log("[NAVIGATION_DB] PASS: 12/12 checks");
