import {
  createBlogCategorySchema,
  blogIdParamsSchema,
  blogTaxonomyListQuerySchema,
  blogCategoryTranslationInputSchema,
  updateBlogTaxonomySchema,
} from "@corporate-web/contracts";
import { Prisma } from "../../generated/prisma/client.js";
import { AppError } from "../../utils/app-error.js";
import { createPaginationMeta } from "../../utils/pagination.js";
import type { BlogCategoryRepository } from "./blog-category.repository.js";

const canonical = (id: string) => blogIdParamsSchema.parse({ id }).id.toLowerCase();
function serialize<T extends { createdAt: Date; updatedAt: Date }>(row: T) {
  return { ...row, createdAt: row.createdAt.toISOString(), updatedAt: row.updatedAt.toISOString() };
}
async function slugWrite<T>(action: () => Promise<T>): Promise<T> {
  try {
    return await action();
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002")
      throw new AppError(
        "BlogCategory slug already exists in this locale",
        409,
        "BLOG_CATEGORY_SLUG_CONFLICT",
      );
    throw error;
  }
}
export class BlogCategoryManagementService {
  constructor(private readonly repo: BlogCategoryRepository) {}
  async list(input: unknown) {
    const query = blogTaxonomyListQuerySchema.parse(input);
    const { total, items } = await this.repo.list(query);
    return { items: items.map(serialize), pagination: createPaginationMeta(query, total) };
  }
  async detail(id: string) {
    return serialize(await this.repo.detail(canonical(id)));
  }
  async create(input: unknown) {
    return serialize(
      await slugWrite(() => this.repo.create(createBlogCategorySchema.parse(input))),
    );
  }
  async update(id: string, input: unknown) {
    return serialize(
      await slugWrite(() => this.repo.update(canonical(id), updateBlogTaxonomySchema.parse(input))),
    );
  }
  remove(id: string) {
    return this.repo.remove(canonical(id));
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
        this.repo.putTranslation(canonical(id), blogCategoryTranslationInputSchema.parse(input)),
      ),
    );
  }
  removeTranslation(id: string) {
    return this.repo.removeTranslation(canonical(id));
  }
}
