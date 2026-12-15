import {
  createTestimonialSchema,
  testimonialIdParamsSchema,
  testimonialListQuerySchema,
  testimonialTranslationInputSchema,
  updateTestimonialSchema,
} from "@corporate-web/contracts";
import { Prisma } from "../../generated/prisma/client.js";
import { AppError } from "../../utils/app-error.js";
import { createPaginationMeta } from "../../utils/pagination.js";
import type { TestimonialRepository } from "./testimonial.repository.js";

const canonical = (id: string) => testimonialIdParamsSchema.parse({ id }).id.toLowerCase();
function serialize<T extends { createdAt: Date; updatedAt: Date }>(row: T) {
  return { ...row, createdAt: row.createdAt.toISOString(), updatedAt: row.updatedAt.toISOString() };
}
async function relationWrite<T>(action: () => Promise<T>): Promise<T> {
  try {
    return await action();
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2003")
      throw new AppError(
        "Testimonial client relation conflict",
        409,
        "TESTIMONIAL_RELATION_CONFLICT",
      );
    throw error;
  }
}
export class TestimonialManagementService {
  constructor(private readonly repo: TestimonialRepository) {}
  async list(input: unknown) {
    const query = testimonialListQuerySchema.parse(input);
    const { total, items } = await this.repo.list(query);
    return { items: items.map(serialize), pagination: createPaginationMeta(query, total) };
  }
  async detail(id: string) {
    return serialize(await this.repo.detail(canonical(id)));
  }
  async create(input: unknown) {
    return serialize(
      await relationWrite(() => this.repo.create(createTestimonialSchema.parse(input))),
    );
  }
  async update(id: string, input: unknown) {
    return serialize(
      await relationWrite(() =>
        this.repo.update(canonical(id), updateTestimonialSchema.parse(input)),
      ),
    );
  }
  remove(id: string) {
    return relationWrite(() => this.repo.remove(canonical(id)));
  }
  async translations(id: string) {
    return (await this.repo.translations(canonical(id))).map(serialize);
  }
  async translation(id: string) {
    return serialize(await this.repo.translation(canonical(id)));
  }
  async putTranslation(id: string, input: unknown) {
    return serialize(
      await this.repo.putTranslation(canonical(id), testimonialTranslationInputSchema.parse(input)),
    );
  }
  removeTranslation(id: string) {
    return this.repo.removeTranslation(canonical(id));
  }
}
