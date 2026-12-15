import {
  corporateEditorialBatchSchema,
  equalEditorialState,
  type CorporateEditorialKind,
  type CorporateEditorialState,
} from "@corporate-web/contracts";
import { Prisma, type PrismaClient } from "../../generated/prisma/client.js";
import { AppError } from "../../utils/app-error.js";

// SQL identifiers are static, never derived from request input.
const tables = {
  services: Prisma.sql`services`,
  projects: Prisma.sql`projects`,
  "case-studies": Prisma.sql`case_studies`,
  "team-members": Prisma.sql`team_members`,
  faqs: Prisma.sql`faqs`,
  testimonials: Prisma.sql`testimonials`,
  clients: Prisma.sql`clients`,
} satisfies Record<CorporateEditorialKind, ReturnType<typeof Prisma.sql>>;

type LockedRow = CorporateEditorialState & { id: string };
export async function applyEditorialBatch(
  db: PrismaClient,
  kind: CorporateEditorialKind,
  input: unknown,
) {
  const { items } = corporateEditorialBatchSchema.parse(input);
  const table = tables[kind];
  return db.$transaction(
    async (tx) => {
      // Same row-lock protocol as the existing repositories, with deterministic lock order.
      const rows = await tx.$queryRaw<LockedRow[]>(Prisma.sql`
      SELECT id, position, is_visible AS "isVisible", is_featured AS "isFeatured"
      FROM ${table} WHERE id IN (${Prisma.join(items.map(({ id }) => Prisma.sql`${id}::uuid`))})
      ORDER BY id FOR UPDATE
    `);
      const byId = new Map(rows.map((row) => [row.id, row]));
      if (rows.length !== items.length)
        throw new AppError("One or more editorial records are missing", 404, "NOT_FOUND");
      for (const item of items) {
        const row = byId.get(item.id.toLowerCase());
        if (!row || !equalEditorialState(row, item.expected)) {
          throw new AppError(
            "Editorial state changed; refresh the list",
            409,
            "EDITORIAL_STATE_CONFLICT",
          );
        }
      }
      const values = Prisma.join(
        items.map(
          ({ id, next }) =>
            Prisma.sql`(${id}::uuid, ${next.position}::integer, ${next.isVisible}::boolean, ${next.isFeatured}::boolean)`,
        ),
      );
      const updated = await tx.$executeRaw(Prisma.sql`
      UPDATE ${table} AS target SET position = source.position,
        is_visible = source.visible, is_featured = source.featured, updated_at = clock_timestamp()
      FROM (VALUES ${values}) AS source(id, position, visible, featured)
      WHERE target.id = source.id
    `);
      if (updated !== items.length) throw new Error("Editorial batch row count mismatch");
      return { updated };
    },
    { isolationLevel: "ReadCommitted", timeout: 10000 },
  );
}
