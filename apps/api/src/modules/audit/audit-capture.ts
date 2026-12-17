import type { RequestHandler } from "express";
import { enableAuditCapture, takeAuditRecord, type AuditRecord } from "./audit-candidate.js";

// Bounded, best-effort response evidence. No raw errors or request data in failure logs.
export function createAuditCapture(
  write: (record: AuditRecord) => Promise<unknown>,
  reportFailure: (requestId: string, reason: "capacity" | "persistence") => void,
  capacity = 256,
) {
  const pending = new Set<Promise<void>>();
  const middleware: RequestHandler = (_req, res, next) => {
    enableAuditCapture(res);
    res.once("finish", () => {
      const record = takeAuditRecord(res);
      if (!record) return;
      if (pending.size >= capacity) {
        reportFailure(record.requestId, "capacity");
        return;
      }
      const task = Promise.resolve()
        .then(() => write(record))
        .then(
          () => {},
          () => {
            reportFailure(record.requestId, "persistence");
          },
        );
      pending.add(task);
      void task.then(
        () => pending.delete(task),
        () => pending.delete(task),
      );
    });
    next();
  };
  async function drain() {
    while (pending.size) await Promise.allSettled([...pending]);
  }
  return { middleware, drain };
}
