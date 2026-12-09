import type { RequestHandler } from "express";
import { pageIdParamsSchema } from "@corporate-web/contracts";
import { prisma } from "../lib/prisma.js";
import { inspectPublicationReadiness } from "../modules/page-builder/block-publication.js";
import { sendSuccess } from "../utils/api-response.js";

export const getPublicationReadiness: RequestHandler = async (req, res) => {
  const { id } = pageIdParamsSchema.parse(req.params);

  const result = await prisma.$transaction((tx) => inspectPublicationReadiness(tx, id, false), {
    isolationLevel: "RepeatableRead",
  });

  sendSuccess(res, result);
};
