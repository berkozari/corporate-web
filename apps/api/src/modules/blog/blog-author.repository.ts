import type {
  BlogAuthorListQuery,
  CreateBlogAuthorInput,
  UpdateBlogAuthorInput,
} from "@corporate-web/contracts";
import type { Prisma, PrismaClient } from "../../generated/prisma/client.js";
import { AppError } from "../../utils/app-error.js";
import { blogAuthorMediaKey, currentBlogMedia, replaceBlogMedia } from "./blog-media.js";
const missing = () => new AppError("Blog author not found", 404, "NOT_FOUND");
async function requireUser(tx: Prisma.TransactionClient, id: string | null | undefined) {
  if (id && !(await tx.user.findUnique({ where: { id }, select: { id: true } })))
    throw new AppError("User not found", 404, "NOT_FOUND");
}
export class BlogAuthorRepository {
  constructor(private readonly db: PrismaClient) {}
  private withAuthor<T>(
    id: string,
    action: (tx: Prisma.TransactionClient) => Promise<T>,
  ): Promise<T> {
    return this.db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM blog_authors WHERE id = ${id}::uuid FOR UPDATE`;
      if (!(await tx.blogAuthor.findUnique({ where: { id }, select: { id: true } })))
        throw missing();
      return action(tx);
    });
  }
  create(data: CreateBlogAuthorInput) {
    return this.db.$transaction(async (tx) => {
      await requireUser(tx, data.userId);
      return tx.blogAuthor.create({ data });
    });
  }
  async detail(id: string) {
    const row = await this.db.blogAuthor.findUnique({ where: { id } });
    if (!row) throw missing();
    return row;
  }
  async list(query: BlogAuthorListQuery) {
    const search = query.search?.replace(/[\\%_]/g, (value) => `\\${value}`);
    const where: Prisma.BlogAuthorWhereInput = {
      ...(query.isActive === undefined ? {} : { isActive: query.isActive }),
      ...(search
        ? {
            OR: [
              { displayName: { contains: search, mode: "insensitive" } },
              { slug: { contains: search, mode: "insensitive" } },
            ],
          }
        : {}),
    };
    const [total, items] = await this.db.$transaction(
      [
        this.db.blogAuthor.count({ where }),
        this.db.blogAuthor.findMany({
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
  update(id: string, data: UpdateBlogAuthorInput) {
    return this.withAuthor(id, async (tx) => {
      await requireUser(tx, data.userId);
      return tx.blogAuthor.update({ where: { id }, data });
    });
  }
  async remove(id: string) {
    await this.withAuthor(id, async (tx) => {
      if (await tx.blogPost.count({ where: { authorId: id } }))
        throw new AppError("Blog author has posts", 409, "BLOG_AUTHOR_IN_USE");
      await replaceBlogMedia(tx, blogAuthorMediaKey(id), null);
      await tx.blogAuthor.delete({ where: { id } });
    });
  }
  media(id: string) {
    return this.withAuthor(id, async (tx) => ({
      photoMediaId: await currentBlogMedia(tx, blogAuthorMediaKey(id)),
    }));
  }
  setMedia(id: string, mediaId: string | null) {
    return this.withAuthor(id, async (tx) => {
      const result = await replaceBlogMedia(tx, blogAuthorMediaKey(id), mediaId);
      await tx.blogAuthor.update({ where: { id }, data: { updatedAt: new Date() } });
      return { photoMediaId: result };
    });
  }
}
