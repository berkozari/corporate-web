import type { Request, Response } from "express";
import { z } from "zod";
import { auditMethodSchema } from "@corporate-web/contracts";
import type { AuthUser } from "@corporate-web/contracts";
import type { Permission } from "../../constants/permissions.js";

export interface AuditCandidate {
  actorId: string;
  actorRole: AuthUser["role"];
  permissions: Permission[];
  method: z.infer<typeof auditMethodSchema>;
  routePattern: string | null;
  resourceId: string | null;
}
export interface AuditRecord extends AuditCandidate {
  requestId: string;
  statusCode: number;
}
const candidates = new WeakMap<Response, AuditCandidate>();
const enabled = new WeakSet<Response>();
export function enableAuditCapture(res: Response) {
  enabled.add(res);
}
export function markAuditMutation(
  req: Request,
  res: Response,
  user: AuthUser,
  permissions: Permission[],
) {
  if (!enabled.has(res)) return;
  const method = auditMethodSchema.safeParse(req.method);
  if (
    !method.success ||
    !z.uuid().safeParse(user.id).success ||
    permissions.length === 0 ||
    permissions.length > 10
  )
    return;
  // Express route.path is the registered template, not originalUrl or user input.
  const route: unknown = req.route;
  const pattern = route && typeof route === "object" && "path" in route ? route.path : null;
  const routePattern =
    typeof pattern === "string" && pattern.length <= 200 && /^\/[a-zA-Z0-9_:/.-]*$/.test(pattern)
      ? pattern
      : null;
  const id = z.uuid().safeParse(req.params.id);
  candidates.set(res, {
    actorId: user.id,
    actorRole: user.role,
    permissions: [...new Set(permissions)].sort(),
    method: method.data,
    routePattern,
    resourceId: id.success ? id.data : null,
  });
}
export function takeAuditRecord(res: Response): AuditRecord | null {
  const candidate = candidates.get(res);
  candidates.delete(res);
  enabled.delete(res);
  const requestId = z.uuid().safeParse(res.getHeader("X-Request-Id"));
  if (!candidate || !requestId.success || res.statusCode < 200 || res.statusCode > 299) return null;
  return { ...candidate, requestId: requestId.data, statusCode: res.statusCode };
}
