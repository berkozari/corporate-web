import type {
  CreateTestimonialInput,
  TestimonialListQuery,
  TestimonialTranslationInput,
  UpdateTestimonialInput,
} from "@corporate-web/contracts";
import type { Prisma, PrismaClient } from "../../generated/prisma/client.js";
import { AppError } from "../../utils/app-error.js";

const summarySelect = {
  id: true,
  authorName: true,
  authorRole: true,
  clientId: true,
  position: true,
  isVisible: true,
  isFeatured: true,
  createdAt: true,
  updatedAt: true,
} satisfies Prisma.TestimonialSelect;
export function testimonialListWhere(query: TestimonialListQuery): Prisma.TestimonialWhereInput {
  const search = query.search?.replace(/[\\%_]/g, (value) => `\\${value}`);
  return {
    ...(query.clientId === undefined ? {} : { clientId: query.clientId }),
    ...(query.isVisible === undefined ? {} : { isVisible: query.isVisible }),
    ...(query.isFeatured === undefined ? {} : { isFeatured: query.isFeatured }),
    ...(search
      ? {
          OR: [
            { authorName: { contains: search, mode: "insensitive" as const } },
            { authorRole: { contains: search, mode: "insensitive" as const } },
            {
              translations: {
                some: {
                  locale: "tr",
                  authorRole: { contains: search, mode: "insensitive" as const },
                },
              },
            },
          ],
        }
      : {}),
  };
}
function missing() {
  return new AppError("Testimonial not found", 404, "NOT_FOUND");
}
export class TestimonialRepository {
  constructor(private readonly db: PrismaClient) {}
  private async withTestimonial<T>(
    id: string,
    action: (tx: Prisma.TransactionClient) => Promise<T>,
  ): Promise<T> {
    return this.db.$transaction(
      async (tx) => {
        await tx.$queryRaw`SELECT id FROM testimonials WHERE id = ${id}::uuid FOR UPDATE`;
        if (!(await tx.testimonial.findUnique({ where: { id }, select: { id: true } })))
          throw missing();
        return action(tx);
      },
      { isolationLevel: "ReadCommitted" },
    );
  }
  create(data: CreateTestimonialInput) {
    return this.db.testimonial.create({ data });
  }
  async detail(id: string) {
    const row = await this.db.testimonial.findUnique({ where: { id } });
    if (!row) throw missing();
    return row;
  }
  async list(query: TestimonialListQuery) {
    const where = testimonialListWhere(query);
    const [total, items] = await this.db.$transaction(
      [
        this.db.testimonial.count({ where }),
        this.db.testimonial.findMany({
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
  update(id: string, data: UpdateTestimonialInput) {
    return this.withTestimonial(id, (tx) => tx.testimonial.update({ where: { id }, data }));
  }
  async remove(id: string) {
    await this.withTestimonial(id, async (tx) => {
      await tx.testimonial.delete({ where: { id } });
    });
  }
  async translations(id: string) {
    // Single relation query with a consistent transaction snapshot.
    return this.withTestimonial(id, (tx) =>
      tx.testimonialTranslation.findMany({
        where: { testimonialId: id },
        orderBy: { locale: "asc" },
      }),
    );
  }
  async translation(id: string) {
    return this.withTestimonial(id, async (tx) => {
      const row = await tx.testimonialTranslation.findUnique({
        where: { testimonialId_locale: { testimonialId: id, locale: "tr" } },
      });
      if (!row) throw new AppError("Testimonial translation not found", 404, "NOT_FOUND");
      return row;
    });
  }
  putTranslation(id: string, data: TestimonialTranslationInput) {
    return this.withTestimonial(id, async (tx) => {
      const row = await tx.testimonialTranslation.upsert({
        where: { testimonialId_locale: { testimonialId: id, locale: "tr" } },
        create: { testimonialId: id, ...data },
        update: { authorRole: data.authorRole, quote: data.quote },
      });
      await tx.testimonial.update({ where: { id }, data: { updatedAt: new Date() } });
      return row;
    });
  }
  async removeTranslation(id: string) {
    await this.withTestimonial(id, async (tx) => {
      const result = await tx.testimonialTranslation.deleteMany({
        where: { testimonialId: id, locale: "tr" },
      });
      if (!result.count) throw new AppError("Testimonial translation not found", 404, "NOT_FOUND");
      await tx.testimonial.update({ where: { id }, data: { updatedAt: new Date() } });
    });
  }
}
