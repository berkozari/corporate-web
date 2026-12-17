import { z } from "zod";
import {
  auditLogSchema,
  auditMethodSchema,
  auditPermissionSchema,
  type AuditLog,
  type PaginatedResult,
} from "@corporate-web/contracts";
import type { Prisma, PrismaClient } from "../../generated/prisma/client.js";
import { paginationQueryShape } from "../../schemas/pagination.schema.js";
import { createPaginationMeta, getPaginationOffset } from "../../utils/pagination.js";
import type { AuditRecord } from "./audit-candidate.js";

export const auditListQuerySchema = z.strictObject({
  ...paginationQueryShape,
  actorId: z.uuid().optional(),
  requestId: z.uuid().optional(),
  method: auditMethodSchema.optional(),
  permission: auditPermissionSchema.optional(),
});
export type AuditListQuery = z.infer<typeof auditListQuerySchema>;
export async function appendAuditLog(client: Pick<PrismaClient, "auditLog">, record: AuditRecord) {
  // Explicit projection: no spread of request, authentication context or arbitrary metadata.
  await client.auditLog.create({
    data: {
      requestId: record.requestId,
      actorId: record.actorId,
      actorRole: record.actorRole,
      permissions: record.permissions,
      method: record.method,
      routePattern: record.routePattern,
      resourceId: record.resourceId,
      statusCode: record.statusCode,
    },
  });
}
export async function listAuditLogs(
  client: PrismaClient,
  query: AuditListQuery,
): Promise<PaginatedResult<AuditLog>> {
  const where: Prisma.AuditLogWhereInput = {
    ...(query.actorId ? { actorId: query.actorId } : {}),
    ...(query.requestId ? { requestId: query.requestId } : {}),
    ...(query.method ? { method: query.method } : {}),
    ...(query.permission ? { permissions: { has: query.permission } } : {}),
  };
  const [rows, total] = await client.$transaction(
    [
      client.auditLog.findMany({
        where,
        orderBy: [{ occurredAt: "desc" }, { id: "desc" }],
        skip: getPaginationOffset(query),
        take: query.limit,
      }),
      client.auditLog.count({ where }),
    ],
    { isolationLevel: "RepeatableRead" },
  );
  return {
    items: rows.map((row) =>
      auditLogSchema.parse({ ...row, occurredAt: row.occurredAt.toISOString() }),
    ),
    pagination: createPaginationMeta(query, total),
  };
}
