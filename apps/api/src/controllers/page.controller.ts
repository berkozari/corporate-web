import type { PageSeoService } from "../modules/pages/page-seo.service.js";
import type { PagePublicationService } from "../modules/pages/page-publication.service.js";
import {
  getPageSlugAvailability,
  type FindTakenSlugs,
} from "../modules/pages/page-slug.service.js";
import type { RequestHandler } from "express";
import {
  pageSlugAvailabilityQuerySchema,
  pageIdParamsSchema,
  type PageSummaryData,
  type PageDetailData,
} from "@corporate-web/contracts";
import { getAuthentication } from "../middlewares/authenticate.middleware.js";
import type { PageService } from "../modules/pages/page.service.js";
import type { PageRecord, PageSummary } from "../modules/pages/page-repository.js";
import { sendCreated, sendPaginated, sendSuccess } from "../utils/api-response.js";

export function serializePageSummary(row: PageSummary): PageSummaryData {
  return {
    id: row.id,
    title: row.title,
    slug: row.slug,
    status: row.status,
    createdById: row.createdById,
    updatedById: row.updatedById,
    publishedAt: row.publishedAt?.toISOString() ?? null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}
export function serializePageDetail(row: PageRecord): PageDetailData {
  return {
    ...serializePageSummary(row),
    body: row.body,
    seoTitle: row.seoTitle,
    seoDescription: row.seoDescription,
  };
}
export function createPageController(service: PageService) {
  const list: RequestHandler = async (req, res) => {
    const result = await service.list(req.query);
    sendPaginated(res, {
      items: result.items.map(serializePageSummary),
      pagination: result.pagination,
    });
  };
  const detail: RequestHandler = async (req, res) => {
    sendSuccess(
      res,
      serializePageDetail(await service.getById(pageIdParamsSchema.parse(req.params).id)),
    );
  };
  const create: RequestHandler = async (req, res) => {
    sendCreated(
      res,
      serializePageDetail(await service.create(req.body, getAuthentication(res).user.id)),
    );
  };
  const update: RequestHandler = async (req, res) => {
    sendSuccess(
      res,
      serializePageDetail(
        await service.update(
          pageIdParamsSchema.parse(req.params).id,
          req.body,
          getAuthentication(res).user.id,
        ),
      ),
    );
  };
  const remove: RequestHandler = async (req, res) => {
    await service.delete(pageIdParamsSchema.parse(req.params).id);
    res.status(204).end();
  };
  return { list, detail, create, update, remove };
}

export function createPageSlugController(findTakenSlugs: FindTakenSlugs): RequestHandler {
  return async (req, res) => {
    const query = pageSlugAvailabilityQuerySchema.parse(req.query);
    sendSuccess(res, await getPageSlugAvailability(query, findTakenSlugs));
  };
}

export function createPagePublicationController(service: PagePublicationService) {
  const publish: RequestHandler = async (req, res) => {
    sendSuccess(
      res,
      serializePageDetail(
        await service.publish(
          pageIdParamsSchema.parse(req.params).id,
          getAuthentication(res).user.id,
        ),
      ),
    );
  };
  const unpublish: RequestHandler = async (req, res) => {
    sendSuccess(
      res,
      serializePageDetail(
        await service.unpublish(
          pageIdParamsSchema.parse(req.params).id,
          getAuthentication(res).user.id,
        ),
      ),
    );
  };
  return { publish, unpublish };
}

export function createPageSeoController(service: PageSeoService): RequestHandler {
  return async (req, res) => {
    sendSuccess(
      res,
      serializePageDetail(
        await service.update(
          pageIdParamsSchema.parse(req.params).id,
          req.body,
          getAuthentication(res).user.id,
        ),
      ),
    );
  };
}
