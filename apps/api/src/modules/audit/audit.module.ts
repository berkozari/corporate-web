import { prisma } from "../../lib/prisma.js";
import { logger } from "../../lib/logger.js";
import { createAuditCapture } from "./audit-capture.js";
import { appendAuditLog } from "./audit.repository.js";

export const auditCapture = createAuditCapture(
  (record) => appendAuditLog(prisma, record),
  (requestId, reason) => logger.error({ requestId, reason }, "Audit evidence not persisted"),
);
