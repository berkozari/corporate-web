import type { RequestHandler } from "express";
import { publicPageParamsSchema } from "@corporate-web/contracts";
import type { PublicPageRepository } from "../modules/localization/public-page.repository.js";
import { AppError } from "../utils/app-error.js";
import { sendSuccess } from "../utils/api-response.js";

function notFound(): never {
  throw new AppError("Page not found", 404, "NOT_FOUND");
}

export function createPublicPageController(repository: PublicPageRepository): RequestHandler {
  return async (req, res) => {
    const params = publicPageParamsSchema.safeParse(req.params);

    if (!params.success) notFound();

    const page = await repository.resolve(params.data.locale, params.data.slug);

    if (!page) notFound();

    sendSuccess(res, page);
  };
}
