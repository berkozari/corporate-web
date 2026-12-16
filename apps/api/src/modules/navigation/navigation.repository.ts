import {
  createNavigationMenuSchema,
  replaceNavigationMenuSchema,
  navigationSiblingPositions,
} from "@corporate-web/contracts";
import { Prisma, type PrismaClient } from "../../generated/prisma/client.js";
import { AppError } from "../../utils/app-error.js";

const select = {
  id: true,
  location: true,
  name: true,
  isEnabled: true,
  version: true,
  items: {
    orderBy: [{ parentId: "asc" }, { position: "asc" }, { id: "asc" }],
    select: {
      id: true,
      parentId: true,
      pageId: true,
      targetType: true,
      label: true,
      routeKey: true,
      externalUrl: true,
      position: true,
      isEnabled: true,
      openInNewTab: true,
      translations: { where: { locale: "tr" }, select: { label: true } },
    },
  },
} satisfies Prisma.MenuSelect;
type Row = Prisma.MenuGetPayload<{ select: typeof select }>;
function dto(row: Row) {
  return {
    ...row,
    items: row.items.map(({ translations, ...item }) => ({
      ...item,
      labelTr: translations[0]?.label ?? null,
    })),
  };
}
const invalid = () => new AppError("Invalid navigation menu", 400, "NAVIGATION_INVALID");
const missing = () => new AppError("Menu not found", 404, "NAVIGATION_NOT_FOUND");
const conflict = () =>
  new AppError("Menu changed; reload before retrying", 409, "NAVIGATION_VERSION_CONFLICT");
function mapError(error: unknown): never {
  if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
    throw new AppError(
      "Menu location or item identifier is already in use",
      409,
      "NAVIGATION_CONFLICT",
    );
  }
  if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2003") {
    throw new AppError(
      "Navigation target or relationship is no longer available",
      409,
      "NAVIGATION_REFERENCE_CONFLICT",
    );
  }
  throw error;
}
export async function listNavigationMenus(db: PrismaClient) {
  return (await db.menu.findMany({ select, orderBy: { location: "asc" } })).map(dto);
}
export async function getNavigationMenu(db: PrismaClient, menuId: string) {
  const row = await db.menu.findUnique({ where: { id: menuId }, select });
  if (!row) throw missing();
  return dto(row);
}
export async function createNavigationMenu(db: PrismaClient, input: unknown) {
  const parsed = createNavigationMenuSchema.safeParse(input);
  if (!parsed.success) throw invalid();
  try {
    return dto(await db.menu.create({ data: { ...parsed.data, isEnabled: false }, select }));
  } catch (error) {
    return mapError(error);
  }
}
export async function replaceNavigationMenu(db: PrismaClient, menuId: string, input: unknown) {
  const parsed = replaceNavigationMenuSchema.safeParse(input);
  if (!parsed.success) throw invalid();
  const { version, name, isEnabled, items } = parsed.data;
  const ordered = navigationSiblingPositions(items);
  try {
    return await db.$transaction(
      async (tx) => {
        // CAS obtains the menu row lock before any item write.
        const claimed = await tx.menu.updateMany({
          where: { id: menuId, version },
          data: { name, isEnabled, version: { increment: 1 } },
        });
        if (claimed.count !== 1) {
          if (!(await tx.menu.findUnique({ where: { id: menuId }, select: { id: true } })))
            throw missing();
          throw conflict();
        }
        const old = await tx.menuItem.findMany({ where: { menuId }, select: { id: true } });
        const oldIds = new Set(old.map(({ id }) => id));
        const requested = new Set(ordered.map(({ id }) => id));
        const removed = [...oldIds].filter((id) => !requested.has(id));
        const pageIds = [
          ...new Set(ordered.flatMap((item) => (item.pageId === null ? [] : [item.pageId]))),
        ];
        if (
          pageIds.length &&
          (await tx.page.count({ where: { id: { in: pageIds } } })) !== pageIds.length
        ) {
          throw new AppError("Navigation page target not found", 400, "NAVIGATION_PAGE_NOT_FOUND");
        }
        // Temporarily detach links; FK RESTRICT then permits removal of any subtree.
        await tx.menuItem.updateMany({
          where: { menuId, parentId: { not: null } },
          data: { parentId: null },
        });
        if (removed.length)
          await tx.menuItem.deleteMany({ where: { menuId, id: { in: removed } } });
        // First create/update all IDs without parent links. Existing IDs retain createdAt.
        for (const item of ordered) {
          const data = {
            parentId: null,
            pageId: item.pageId,
            targetType: item.targetType,
            label: item.label,
            routeKey: item.routeKey,
            externalUrl: item.externalUrl,
            position: item.position,
            isEnabled: item.isEnabled,
            openInNewTab: item.openInNewTab,
          };
          if (oldIds.has(item.id)) await tx.menuItem.update({ where: { id: item.id }, data });
          else await tx.menuItem.create({ data: { id: item.id, menuId, ...data } });
        }
        for (const item of ordered) {
          if (item.parentId !== null)
            await tx.menuItem.update({ where: { id: item.id }, data: { parentId: item.parentId } });
          if (item.labelTr === null)
            await tx.menuItemTranslation.deleteMany({
              where: { menuItemId: item.id, locale: "tr" },
            });
          else
            await tx.menuItemTranslation.upsert({
              where: { menuItemId_locale: { menuItemId: item.id, locale: "tr" } },
              create: { menuItemId: item.id, locale: "tr", label: item.labelTr },
              update: { label: item.labelTr },
            });
        }
        return dto(await tx.menu.findUniqueOrThrow({ where: { id: menuId }, select }));
      },
      { timeout: 30000 },
    );
  } catch (error) {
    return mapError(error);
  }
}
