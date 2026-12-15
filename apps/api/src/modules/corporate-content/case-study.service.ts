import {
  createCaseStudySchema,
  caseStudyIdParamsSchema,
  caseStudyListQuerySchema,
  caseStudyMediaSchema,
  caseStudyTranslationInputSchema,
  updateCaseStudySchema,
} from "@corporate-web/contracts";
import { Prisma } from "../../generated/prisma/client.js";
import { AppError } from "../../utils/app-error.js";
import { createPaginationMeta } from "../../utils/pagination.js";
import type { CaseStudyRepository } from "./case-study.repository.js";

const canonical = (id: string) => caseStudyIdParamsSchema.parse({ id }).id.toLowerCase();
function serialize<T extends { createdAt: Date; updatedAt: Date }>(row: T) {
  return { ...row, createdAt: row.createdAt.toISOString(), updatedAt: row.updatedAt.toISOString() };
}
async function slugWrite<T>(action: () => Promise<T>): Promise<T> {
  try {
    return await action();
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002")
      throw new AppError(
        "CaseStudy slug already exists in this locale",
        409,
        "CASE_STUDY_SLUG_CONFLICT",
      );
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2003")
      throw new AppError("CaseStudy relation conflict", 409, "CASE_STUDY_RELATION_CONFLICT");
    throw error;
  }
}
export class CaseStudyManagementService {
  constructor(private readonly repo: CaseStudyRepository) {}
  async list(input: unknown) {
    const query = caseStudyListQuerySchema.parse(input);
    const { total, items } = await this.repo.list(query);
    return { items: items.map(serialize), pagination: createPaginationMeta(query, total) };
  }
  async detail(id: string) {
    return serialize(await this.repo.detail(canonical(id)));
  }
  async create(input: unknown) {
    return serialize(await slugWrite(() => this.repo.create(createCaseStudySchema.parse(input))));
  }
  async update(id: string, input: unknown) {
    return serialize(
      await slugWrite(() => this.repo.update(canonical(id), updateCaseStudySchema.parse(input))),
    );
  }
  remove(id: string) {
    return slugWrite(() => this.repo.remove(canonical(id)));
  }
  async translations(id: string) {
    return (await this.repo.translations(canonical(id))).map(serialize);
  }
  async translation(id: string) {
    return serialize(await this.repo.translation(canonical(id)));
  }
  async putTranslation(id: string, input: unknown) {
    return serialize(
      await slugWrite(() =>
        this.repo.putTranslation(canonical(id), caseStudyTranslationInputSchema.parse(input)),
      ),
    );
  }
  removeTranslation(id: string) {
    return this.repo.removeTranslation(canonical(id));
  }
  media(id: string) {
    return this.repo.media(canonical(id));
  }
  setMedia(id: string, input: unknown) {
    return this.repo.setMedia(
      canonical(id),
      caseStudyMediaSchema.parse(input).coverMediaId?.toLowerCase() ?? null,
    );
  }
}
