import { Router } from "express";
import { rankedContentSearchQuerySchema } from "@corporate-web/contracts";
import { prisma } from "../lib/prisma.js";
import { consumePublicSearchRequests } from "../lib/login-rate-limit.js";
import { enforceLimit } from "../controllers/auth.controller.js";
import { RankedContentSearchRepository } from "../modules/search/ranked-content-search.repository.js";
import { sendSuccess } from "../utils/api-response.js";

export function createPublicSearchRouter(): Router {
  const router = Router();
  const repository = new RankedContentSearchRepository(prisma);
  router.get("/public/search", async (req, res) => {
    res.set("Cache-Control", "no-store");
    enforceLimit(
      res,
      await consumePublicSearchRequests(req.ip ?? req.socket.remoteAddress ?? "unknown"),
    );
    const query = rankedContentSearchQuerySchema.parse(req.query);
    sendSuccess(res, await repository.search(query));
  });
  return router;
}
