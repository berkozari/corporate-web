import type { RequestHandler } from "express";
import { markAuditMutation } from "../modules/audit/audit-candidate.js";
import { hasPermission, type Permission } from "../constants/permissions.js";
import { getAuthentication } from "./authenticate.middleware.js";
import { AppError } from "../utils/app-error.js";

export function requirePermissions(...permissions: Permission[]): RequestHandler {
  return (req, res, next) => {
    const { user } = getAuthentication(res);
    if (
      permissions.length === 0 ||
      !permissions.every((permission) => hasPermission(user.role, permission))
    ) {
      throw new AppError("Insufficient permissions", 403, "FORBIDDEN");
    }
    markAuditMutation(req, res, user, permissions);
    next();
  };
}
