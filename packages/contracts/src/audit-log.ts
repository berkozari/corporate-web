import { z } from "zod";
import { paginatedResponseSchema } from "./pagination.js";

export const auditMethodSchema = z.enum(["POST", "PUT", "PATCH", "DELETE"]);
export const auditPermissionSchema = z
  .string()
  .min(3)
  .max(80)
  .regex(/^[a-z][a-z-]*:[a-z][a-z-]*$/);
export const auditLogSchema = z.strictObject({
  id: z.uuid(),
  requestId: z.uuid(),
  actorId: z.uuid(),
  actorRole: z.enum(["ADMIN", "EDITOR", "AUTHOR"]),
  permissions: z.array(auditPermissionSchema).min(1).max(10),
  method: auditMethodSchema,
  routePattern: z.string().max(200).nullable(),
  resourceId: z.uuid().nullable(),
  statusCode: z.number().int().min(200).max(299),
  occurredAt: z.iso.datetime(),
});
export type AuditLog = z.infer<typeof auditLogSchema>;
export const auditLogListResponseSchema = paginatedResponseSchema(auditLogSchema);
