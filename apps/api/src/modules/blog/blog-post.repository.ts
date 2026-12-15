import type {
  CreateBlogPostInput,
  BlogPostListQuery,
  BlogPostTranslationInput,
  UpdateBlogPostInput,
} from "@corporate-web/contracts";
import type { Prisma, PrismaClient } from "../../generated/prisma/client.js";
import { AppError } from "../../utils/app-error.js";
import { currentBlogMedia, replaceBlogMedia, blogPostMediaKey } from "./blog-media.js";

const summarySelect = {
  id: true,
  title: true,
  slug: true,
  excerpt: true,
  authorId: true,
  isFeatured: true,
  createdAt: true,
  updatedAt: true,
} satisfies Prisma.BlogPostSelect;
export function blogPostListWhere(query: BlogPostListQuery): Prisma.BlogPostWhereInput {
  const search = query.search?.replace(/[\\%_]/g, (value) => `\\${value}`);
  return {
    ...(query.authorId === undefined ? {} : { authorId: query.authorId }),
    ...(query.categoryId === undefined
      ? {}
      : { categories: { some: { categoryId: query.categoryId } } }),
    ...(query.tagId === undefined ? {} : { tags: { some: { tagId: query.tagId } } }),
    ...(query.isFeatured === undefined ? {} : { isFeatured: query.isFeatured }),
    ...(search
      ? {
          OR: [
            { title: { contains: search, mode: "insensitive" as const } },
            { slug: { contains: search, mode: "insensitive" as const } },
            {
              translations: {
                some: {
                  locale: "tr",
                  OR: [
                    { title: { contains: search, mode: "insensitive" as const } },
                    { slug: { contains: search, mode: "insensitive" as const } },
                  ],
                },
              },
            },
          ],
        }
      : {}),
  };
}
function missing() {
  return new AppError("BlogPost not found", 404, "NOT_FOUND");
}
async function requireActiveAuthor(tx: Prisma.TransactionClient, id: string) {
  await tx.$queryRaw`SELECT id FROM blog_authors WHERE id = ${id}::uuid FOR UPDATE`;
  const author = await tx.blogAuthor.findUnique({ where: { id }, select: { isActive: true } });
  if (!author) throw new AppError("Blog author not found", 404, "NOT_FOUND");
  if (!author.isActive) throw new AppError("Blog author is inactive", 409, "BLOG_AUTHOR_INACTIVE");
}
export class BlogPostRepository {
  constructor(private readonly db: PrismaClient) {}
  private async withBlogPost<T>(
    id: string,
    action: (tx: Prisma.TransactionClient) => Promise<T>,
  ): Promise<T> {
    return this.db.$transaction(
      async (tx) => {
        await tx.$queryRaw`SELECT id FROM blog_posts WHERE id = ${id}::uuid FOR UPDATE`;
        if (!(await tx.blogPost.findUnique({ where: { id }, select: { id: true } })))
          throw missing();
        return action(tx);
      },
      { isolationLevel: "ReadCommitted" },
    );
  }
  create(data: CreateBlogPostInput) {
    return this.db.$transaction(async (tx) => {
      await requireActiveAuthor(tx, data.authorId);
      return tx.blogPost.create({ data });
    });
  }
  async detail(id: string) {
    const row = await this.db.blogPost.findUnique({ where: { id } });
    if (!row) throw missing();
    return row;
  }
  async list(query: BlogPostListQuery) {
    const where = blogPostListWhere(query);
    const [total, items] = await this.db.$transaction(
      [
        this.db.blogPost.count({ where }),
        this.db.blogPost.findMany({
          where,
          select: summarySelect,
          skip: (query.page - 1) * query.limit,
          take: query.limit,
          orderBy: [{ [query.sortBy]: query.sortOrder }, { id: "asc" }],
        }),
      ],
      { isolationLevel: "RepeatableRead" },
    );
    return { total, items };
  }
  update(id: string, data: UpdateBlogPostInput) {
    return this.withBlogPost(id, async (tx) => {
      if (data.authorId !== undefined) await requireActiveAuthor(tx, data.authorId);
      return tx.blogPost.update({ where: { id }, data });
    });
  }
  async remove(id: string) {
    await this.withBlogPost(id, async (tx) => {
      if (await tx.blogRevision.count({ where: { postId: id } }))
        throw new AppError(
          "Blog post has revision history; unpublish instead of deleting",
          409,
          "BLOG_REVISION_HISTORY_IN_USE",
        );
      await replaceBlogMedia(tx, blogPostMediaKey(id), null);
      await tx.blogPost.delete({ where: { id } });
    });
  }
  async translations(id: string) {
    // Single relation query with a consistent transaction snapshot.
    return this.withBlogPost(id, (tx) =>
      tx.blogPostTranslation.findMany({ where: { postId: id }, orderBy: { locale: "asc" } }),
    );
  }
  async translation(id: string) {
    return this.withBlogPost(id, async (tx) => {
      const row = await tx.blogPostTranslation.findUnique({
        where: { postId_locale: { postId: id, locale: "tr" } },
      });
      if (!row) throw new AppError("BlogPost translation not found", 404, "NOT_FOUND");
      return row;
    });
  }
  putTranslation(id: string, data: BlogPostTranslationInput) {
    return this.withBlogPost(id, async (tx) => {
      const row = await tx.blogPostTranslation.upsert({
        where: { postId_locale: { postId: id, locale: "tr" } },
        create: { postId: id, ...data },
        update: {
          title: data.title,
          slug: data.slug,
          excerpt: data.excerpt,
          body: data.body,
          seoTitle: data.seoTitle,
          seoDescription: data.seoDescription,
        },
      });
      await tx.blogPost.update({ where: { id }, data: { updatedAt: new Date() } });
      return row;
    });
  }
  async removeTranslation(id: string) {
    await this.withBlogPost(id, async (tx) => {
      const result = await tx.blogPostTranslation.deleteMany({
        where: { postId: id, locale: "tr" },
      });
      if (!result.count) throw new AppError("BlogPost translation not found", 404, "NOT_FOUND");
      await tx.blogPost.update({ where: { id }, data: { updatedAt: new Date() } });
    });
  }
  media(id: string) {
    return this.withBlogPost(id, async (tx) => ({
      coverMediaId: await currentBlogMedia(tx, blogPostMediaKey(id)),
    }));
  }
  setMedia(id: string, mediaId: string | null) {
    return this.withBlogPost(id, async (tx) => {
      const result = await replaceBlogMedia(tx, blogPostMediaKey(id), mediaId);
      await tx.blogPost.update({ where: { id }, data: { updatedAt: new Date() } });
      return { coverMediaId: result };
    });
  }
}
