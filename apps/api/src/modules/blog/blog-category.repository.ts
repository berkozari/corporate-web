import type {
  CreateBlogCategoryInput,
  BlogCategoryTranslationInput,
  UpdateBlogTaxonomyInput,
  BlogTaxonomyListQuery,
} from "@corporate-web/contracts";
import type { Prisma, PrismaClient } from "../../generated/prisma/client.js";
import { AppError } from "../../utils/app-error.js";
const missing = () => new AppError("Blog category not found", 404, "NOT_FOUND");
export class BlogCategoryRepository {
  constructor(private readonly db: PrismaClient) {}
  private withOwner<T>(
    id: string,
    action: (tx: Prisma.TransactionClient) => Promise<T>,
  ): Promise<T> {
    return this.db.$transaction(
      async (tx) => {
        await tx.$queryRaw`SELECT id FROM blog_categories WHERE id = ${id}::uuid FOR UPDATE`;
        if (!(await tx.blogCategory.findUnique({ where: { id }, select: { id: true } })))
          throw missing();
        return action(tx);
      },
      { isolationLevel: "ReadCommitted" },
    );
  }
  create(data: CreateBlogCategoryInput) {
    return this.db.blogCategory.create({ data });
  }
  async detail(id: string) {
    const row = await this.db.blogCategory.findUnique({ where: { id } });
    if (!row) throw missing();
    return row;
  }
  async list(query: BlogTaxonomyListQuery) {
    const search = query.search?.replace(/[\\%_]/g, (value) => `\\${value}`);
    const where: Prisma.BlogCategoryWhereInput = search
      ? {
          OR: [
            { name: { contains: search, mode: "insensitive" } },
            { slug: { contains: search, mode: "insensitive" } },
            {
              translations: {
                some: {
                  locale: "tr",
                  OR: [
                    { name: { contains: search, mode: "insensitive" } },
                    { slug: { contains: search, mode: "insensitive" } },
                  ],
                },
              },
            },
          ],
        }
      : {};
    const [total, items] = await this.db.$transaction(
      [
        this.db.blogCategory.count({ where }),
        this.db.blogCategory.findMany({
          where,
          skip: (query.page - 1) * query.limit,
          take: query.limit,
          orderBy: [{ [query.sortBy]: query.sortOrder }, { id: "asc" }],
        }),
      ],
      { isolationLevel: "RepeatableRead" },
    );
    return { total, items };
  }
  update(id: string, data: UpdateBlogTaxonomyInput) {
    return this.withOwner(id, (tx) => tx.blogCategory.update({ where: { id }, data }));
  }
  async remove(id: string) {
    await this.withOwner(id, async (tx) => {
      if (await tx.blogPostCategory.count({ where: { categoryId: id } }))
        throw new AppError("Blog category is assigned to posts", 409, "BLOG_CATEGORY_IN_USE");
      await tx.blogCategory.delete({ where: { id } });
    });
  }
  translations(id: string) {
    return this.withOwner(id, (tx) =>
      tx.blogCategoryTranslation.findMany({
        where: { categoryId: id },
        orderBy: { locale: "asc" },
      }),
    );
  }
  translation(id: string) {
    return this.withOwner(id, async (tx) => {
      const row = await tx.blogCategoryTranslation.findUnique({
        where: { categoryId_locale: { categoryId: id, locale: "tr" } },
      });
      if (!row) throw new AppError("Blog category translation not found", 404, "NOT_FOUND");
      return row;
    });
  }
  putTranslation(id: string, data: BlogCategoryTranslationInput) {
    return this.withOwner(id, async (tx) => {
      const row = await tx.blogCategoryTranslation.upsert({
        where: { categoryId_locale: { categoryId: id, locale: "tr" } },
        create: { categoryId: id, ...data },
        update: { name: data.name, slug: data.slug, description: data.description },
      });
      await tx.blogCategory.update({ where: { id }, data: { updatedAt: new Date() } });
      return row;
    });
  }
  async removeTranslation(id: string) {
    await this.withOwner(id, async (tx) => {
      const result = await tx.blogCategoryTranslation.deleteMany({
        where: { categoryId: id, locale: "tr" },
      });
      if (!result.count)
        throw new AppError("Blog category translation not found", 404, "NOT_FOUND");
      await tx.blogCategory.update({ where: { id }, data: { updatedAt: new Date() } });
    });
  }
}
