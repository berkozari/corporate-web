import {
  createBlogAuthorSchema,
  blogIdParamsSchema,
  blogAuthorListQuerySchema,
  blogAuthorMediaSchema,
  updateBlogAuthorSchema,
} from "@corporate-web/contracts";
import { Prisma } from "../../generated/prisma/client.js";
import { AppError } from "../../utils/app-error.js";
import { createPaginationMeta } from "../../utils/pagination.js";
import type { BlogAuthorRepository } from "./blog-author.repository.js";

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
        "Blog author slug or user link already exists",
        409,
        "BLOG_AUTHOR_CONFLICT",
      );
    throw error;
  }
}
export class BlogAuthorManagementService {
  constructor(private readonly repo: BlogAuthorRepository) {}
  async list(input: unknown) {
    const query = blogAuthorListQuerySchema.parse(input);
    const { total, items } = await this.repo.list(query);
    return { items: items.map(serialize), pagination: createPaginationMeta(query, total) };
  }
  async detail(id: string) {
    return serialize(await this.repo.detail(canonical(id)));
  }
  async create(input: unknown) {
    return serialize(await slugWrite(() => this.repo.create(createBlogAuthorSchema.parse(input))));
  }
  async update(id: string, input: unknown) {
    return serialize(
      await slugWrite(() => this.repo.update(canonical(id), updateBlogAuthorSchema.parse(input))),
    );
  }
  remove(id: string) {
    return this.repo.remove(canonical(id));
  }
  media(id: string) {
    return this.repo.media(canonical(id));
  }
  setMedia(id: string, input: unknown) {
    return this.repo.setMedia(
      canonical(id),
      blogAuthorMediaSchema.parse(input).photoMediaId?.toLowerCase() ?? null,
    );
  }
}
