import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { env } from "../src/config/env.js";
import { prisma, connectDatabase, disconnectDatabase } from "../src/lib/prisma.js";
import {
  createNavigationMenu,
  getNavigationMenu,
  replaceNavigationMenu,
} from "../src/modules/navigation/navigation.repository.js";
const url = new URL(env.DATABASE_URL);
assert.notEqual(env.NODE_ENV, "production");
assert.ok(["localhost", "127.0.0.1", "[::1]"].includes(url.hostname));
assert.equal(url.port, "5435");
assert.ok(["/corporate_web", "/corporate_web_test"].includes(url.pathname));
let menu;
const group = (id, parentId = null) => ({
  id,
  parentId,
  label: "Fixture",
  labelTr: "Test",
  targetType: "GROUP",
  pageId: null,
  routeKey: null,
  externalUrl: null,
  openInNewTab: false,
  isEnabled: true,
});
try {
  await connectDatabase();
  const used = await prisma.menu.findMany({ select: { location: true } });
  const location = ["HEADER", "FOOTER", "UTILITY"].find(
    (value) => !used.some((row) => row.location === value),
  );
  assert.ok(location, "Use an isolated local database with one empty menu location");
  menu = await createNavigationMenu(prisma, { location, name: "Synthetic navigation fixture" });
  assert.equal(menu.version, 0);
  assert.equal(menu.isEnabled, false);
  const a = randomUUID(),
    b = randomUUID(),
    c = randomUUID();
  const input = {
    version: 0,
    name: menu.name,
    isEnabled: true,
    items: [group(a), group(b, a), group(c)],
  };
  const first = await replaceNavigationMenu(prisma, menu.id, input);
  assert.equal(first.version, 1);
  assert.equal(first.items.length, 3);
  assert.equal(first.items.find((row) => row.id === b).parentId, a);
  assert.equal(first.items.find((row) => row.id === b).labelTr, "Test");
  console.log("[NAVIGATION_REPO] PASS: atomic tree create");
  await assert.rejects(
    replaceNavigationMenu(prisma, menu.id, input),
    (error) => error.statusCode === 409,
  );
  assert.deepEqual(await getNavigationMenu(prisma, menu.id), first);
  console.log("[NAVIGATION_REPO] PASS: stale version");
  await assert.rejects(
    replaceNavigationMenu(prisma, menu.id, {
      ...input,
      version: 1,
      items: [{ ...group(a), targetType: "PAGE", pageId: randomUUID() }],
    }),
    (error) => error.statusCode === 400,
  );
  assert.deepEqual(await getNavigationMenu(prisma, menu.id), first);
  console.log("[NAVIGATION_REPO] PASS: rollback invalid page");
  const change = {
    ...input,
    version: 1,
    items: [group(c), { ...group(b), labelTr: null }, group(a)],
  };
  const results = await Promise.allSettled([
    replaceNavigationMenu(prisma, menu.id, change),
    replaceNavigationMenu(prisma, menu.id, change),
  ]);
  assert.equal(results.filter((row) => row.status === "fulfilled").length, 1);
  assert.equal(
    results.filter((row) => row.status === "rejected" && row.reason.statusCode === 409).length,
    1,
  );
  const saved = await getNavigationMenu(prisma, menu.id);
  assert.equal(saved.version, 2);
  assert.deepEqual(
    saved.items.map((row) => [row.id, row.position]),
    [
      [c, 0],
      [b, 1],
      [a, 2],
    ],
  );
  assert.equal(saved.items.find((row) => row.id === b).labelTr, null);
  console.log("[NAVIGATION_REPO] PASS: concurrent reorder and translation removal");
  const last = await replaceNavigationMenu(prisma, menu.id, { ...input, version: 2, items: [] });
  assert.equal(last.items.length, 0);
  assert.equal(last.version, 3);
  console.log("[NAVIGATION_REPO] PASS: delete tree");
  console.log("[NAVIGATION_REPO] PASS: 5/5 checks");
} finally {
  try {
    if (menu)
      await prisma.$transaction(async (tx) => {
        await tx.menuItem.updateMany({
          where: { menuId: menu.id, parentId: { not: null } },
          data: { parentId: null },
        });
        await tx.menuItem.deleteMany({ where: { menuId: menu.id } });
        await tx.menu.delete({ where: { id: menu.id } });
      });
  } finally {
    await disconnectDatabase();
  }
}
