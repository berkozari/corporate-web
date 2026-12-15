import type {
  BlogPostRelationshipsInput,
  ReplaceBlogPostRelationshipsInput,
} from "@corporate-web/contracts";
import { Prisma, type PrismaClient } from "../../generated/prisma/client.js";
import { AppError } from "../../utils/app-error.js";
const sorted = (ids: string[]) => ids.map((id) => id.toLowerCase()).sort();
const canonical = (value: BlogPostRelationshipsInput) => ({
  categoryIds: sorted(value.categoryIds),
  tagIds: sorted(value.tagIds),
});
const equal = (a: BlogPostRelationshipsInput, b: BlogPostRelationshipsInput) =>
  JSON.stringify(a) === JSON.stringify(b);
async function current(
  tx: Prisma.TransactionClient,
  postId: string,
): Promise<BlogPostRelationshipsInput> {
  const categories = await tx.blogPostCategory.findMany({
    where: { postId },
    select: { categoryId: true },
  });
  const tags = await tx.blogPostTag.findMany({ where: { postId }, select: { tagId: true } });
  return canonical({
    categoryIds: categories.map((row) => row.categoryId),
    tagIds: tags.map((row) => row.tagId),
  });
}
async function validateTargets(tx: Prisma.TransactionClient, next: BlogPostRelationshipsInput) {
  // Fixed table order; parameterized UUID values; key-share locks prevent concurrent deletion.
  if (next.categoryIds.length) {
    const ids = Prisma.join(next.categoryIds.map((id) => Prisma.sql`${id}::uuid`));
    const rows = await tx.$queryRaw<
      { id: string }[]
    >`SELECT id FROM blog_categories WHERE id IN (${ids}) ORDER BY id FOR KEY SHARE`;
    if (rows.length !== next.categoryIds.length)
      throw new AppError("Blog category not found", 404, "NOT_FOUND");
  }
  if (next.tagIds.length) {
    const ids = Prisma.join(next.tagIds.map((id) => Prisma.sql`${id}::uuid`));
    const rows = await tx.$queryRaw<
      { id: string }[]
    >`SELECT id FROM blog_tags WHERE id IN (${ids}) ORDER BY id FOR KEY SHARE`;
    if (rows.length !== next.tagIds.length)
      throw new AppError("Blog tag not found", 404, "NOT_FOUND");
  }
}
export class BlogRelationshipsRepository {
  constructor(private readonly db: PrismaClient) {}
  private withPost<T>(
    postId: string,
    action: (tx: Prisma.TransactionClient) => Promise<T>,
  ): Promise<T> {
    return this.db.$transaction(
      async (tx) => {
        await tx.$queryRaw`SELECT id FROM blog_posts WHERE id = ${postId}::uuid FOR UPDATE`;
        if (!(await tx.blogPost.findUnique({ where: { id: postId }, select: { id: true } })))
          throw new AppError("Blog post not found", 404, "NOT_FOUND");
        return action(tx);
      },
      { isolationLevel: "ReadCommitted" },
    );
  }
  get(postId: string) {
    return this.withPost(postId, (tx) => current(tx, postId));
  }
  replace(postId: string, input: ReplaceBlogPostRelationshipsInput) {
    return this.withPost(postId, async (tx) => {
      const before = await current(tx, postId);
      const expected = canonical(input.expected);
      const next = canonical(input.next);
      if (!equal(before, expected))
        throw new AppError(
          "Blog relationships have changed; reload before saving",
          409,
          "BLOG_RELATIONSHIPS_CONFLICT",
        );
      if (equal(before, next)) return before;
      await validateTargets(tx, next);
      const removedCategories = before.categoryIds.filter((id) => !next.categoryIds.includes(id));
      const addedCategories = next.categoryIds.filter((id) => !before.categoryIds.includes(id));
      const removedTags = before.tagIds.filter((id) => !next.tagIds.includes(id));
      const addedTags = next.tagIds.filter((id) => !before.tagIds.includes(id));
      if (removedCategories.length)
        await tx.blogPostCategory.deleteMany({
          where: { postId, categoryId: { in: removedCategories } },
        });
      if (removedTags.length)
        await tx.blogPostTag.deleteMany({ where: { postId, tagId: { in: removedTags } } });
      if (addedCategories.length)
        await tx.blogPostCategory.createMany({
          data: addedCategories.map((categoryId) => ({ postId, categoryId })),
        });
      if (addedTags.length)
        await tx.blogPostTag.createMany({ data: addedTags.map((tagId) => ({ postId, tagId })) });
      await tx.blogPost.update({ where: { id: postId }, data: { updatedAt: new Date() } });
      return next;
    });
  }
}
