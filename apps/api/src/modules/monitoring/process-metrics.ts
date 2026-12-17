import type { RequestHandler } from "express";
export function createProcessMetrics() {
  let responses = 0,
    clientErrors = 0,
    serverErrors = 0;
  const middleware: RequestHandler = (_req, res, next) => {
    res.once("finish", () => {
      responses++;
      if (res.statusCode >= 500) serverErrors++;
      else if (res.statusCode >= 400) clientErrors++;
    });
    next();
  };
  return {
    middleware,
    snapshot: () => {
      const { rss, heapUsed } = process.memoryUsage();
      return {
        uptimeSeconds: Math.floor(process.uptime()),
        rssBytes: rss,
        heapUsedBytes: heapUsed,
        responses,
        clientErrors,
        serverErrors,
      };
    },
  };
}
export const processMetrics = createProcessMetrics();
