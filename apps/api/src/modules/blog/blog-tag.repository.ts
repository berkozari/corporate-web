import type {
  CreateBlogTagInput,
  BlogTagTranslationInput,
  UpdateBlogTaxonomyInput,
  BlogTaxonomyListQuery,
} from "@corporate-web/contracts";
import type { Prisma, PrismaClient } from "../../generated/prisma/client.js";
import { AppError } from "../../utils/app-error.js";
const missing = () => new AppError("Blog tag not found", 404, "NOT_FOUND");
export class BlogTagRepository {
  constructor(private readonly db: PrismaClient) {}
  private withOwner<T>(
    id: string,
    action: (tx: Prisma.TransactionClient) => Promise<T>,
  ): Promise<T> {
    return this.db.$transaction(
      async (tx) => {
        await tx.$queryRaw`SELECT id FROM blog_tags WHERE id = ${id}::uuid FOR UPDATE`;
        if (!(await tx.blogTag.findUnique({ where: { id }, select: { id: true } })))
          throw missing();
        return action(tx);
      },
      { isolationLevel: "ReadCommitted" },
    );
  }
  create(data: CreateBlogTagInput) {
    return this.db.blogTag.create({ data });
  }
  async detail(id: string) {
    const row = await this.db.blogTag.findUnique({ where: { id } });
    if (!row) throw missing();
    return row;
  }
  async list(query: BlogTaxonomyListQuery) {
    const search = query.search?.replace(/[\\%_]/g, (value) => `\\${value}`);
    const where: Prisma.BlogTagWhereInput = search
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
        this.db.blogTag.count({ where }),
        this.db.blogTag.findMany({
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
    return this.withOwner(id, (tx) => tx.blogTag.update({ where: { id }, data }));
  }
  async remove(id: string) {
    await this.withOwner(id, async (tx) => {
      if (await tx.blogPostTag.count({ where: { tagId: id } }))
        throw new AppError("Blog tag is assigned to posts", 409, "BLOG_TAG_IN_USE");
      await tx.blogTag.delete({ where: { id } });
    });
  }
  translations(id: string) {
    return this.withOwner(id, (tx) =>
      tx.blogTagTranslation.findMany({ where: { tagId: id }, orderBy: { locale: "asc" } }),
    );
  }
  translation(id: string) {
    return this.withOwner(id, async (tx) => {
      const row = await tx.blogTagTranslation.findUnique({
        where: { tagId_locale: { tagId: id, locale: "tr" } },
      });
      if (!row) throw new AppError("Blog tag translation not found", 404, "NOT_FOUND");
      return row;
    });
  }
  putTranslation(id: string, data: BlogTagTranslationInput) {
    return this.withOwner(id, async (tx) => {
      const row = await tx.blogTagTranslation.upsert({
        where: { tagId_locale: { tagId: id, locale: "tr" } },
        create: { tagId: id, ...data },
        update: { name: data.name, slug: data.slug, description: data.description },
      });
      await tx.blogTag.update({ where: { id }, data: { updatedAt: new Date() } });
      return row;
    });
  }
  async removeTranslation(id: string) {
    await this.withOwner(id, async (tx) => {
      const result = await tx.blogTagTranslation.deleteMany({ where: { tagId: id, locale: "tr" } });
      if (!result.count) throw new AppError("Blog tag translation not found", 404, "NOT_FOUND");
      await tx.blogTag.update({ where: { id }, data: { updatedAt: new Date() } });
    });
  }
}
