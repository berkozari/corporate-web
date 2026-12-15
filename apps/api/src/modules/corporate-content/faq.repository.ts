import type {
  CreateFaqInput,
  FaqListQuery,
  FaqTranslationInput,
  UpdateFaqInput,
} from "@corporate-web/contracts";
import type { Prisma, PrismaClient } from "../../generated/prisma/client.js";
import { AppError } from "../../utils/app-error.js";

const summarySelect = {
  id: true,
  question: true,
  position: true,
  isVisible: true,
  isFeatured: true,
  createdAt: true,
  updatedAt: true,
} satisfies Prisma.FaqSelect;
export function faqListWhere(query: FaqListQuery): Prisma.FaqWhereInput {
  const search = query.search?.replace(/[\\%_]/g, (value) => `\\${value}`);
  return {
    ...(query.isVisible === undefined ? {} : { isVisible: query.isVisible }),
    ...(query.isFeatured === undefined ? {} : { isFeatured: query.isFeatured }),
    ...(search
      ? {
          OR: [
            { question: { contains: search, mode: "insensitive" as const } },
            {
              translations: {
                some: {
                  locale: "tr",
                  question: { contains: search, mode: "insensitive" as const },
                },
              },
            },
          ],
        }
      : {}),
  };
}
function missing() {
  return new AppError("Faq not found", 404, "NOT_FOUND");
}
export class FaqRepository {
  constructor(private readonly db: PrismaClient) {}
  private async withFaq<T>(
    id: string,
    action: (tx: Prisma.TransactionClient) => Promise<T>,
  ): Promise<T> {
    return this.db.$transaction(
      async (tx) => {
        await tx.$queryRaw`SELECT id FROM faqs WHERE id = ${id}::uuid FOR UPDATE`;
        if (!(await tx.faq.findUnique({ where: { id }, select: { id: true } }))) throw missing();
        return action(tx);
      },
      { isolationLevel: "ReadCommitted" },
    );
  }
  create(data: CreateFaqInput) {
    return this.db.faq.create({ data });
  }
  async detail(id: string) {
    const row = await this.db.faq.findUnique({ where: { id } });
    if (!row) throw missing();
    return row;
  }
  async list(query: FaqListQuery) {
    const where = faqListWhere(query);
    const [total, items] = await this.db.$transaction(
      [
        this.db.faq.count({ where }),
        this.db.faq.findMany({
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
  update(id: string, data: UpdateFaqInput) {
    return this.withFaq(id, (tx) => tx.faq.update({ where: { id }, data }));
  }
  async remove(id: string) {
    await this.withFaq(id, async (tx) => {
      await tx.faq.delete({ where: { id } });
    });
  }
  async translations(id: string) {
    // Single relation query with a consistent transaction snapshot.
    return this.withFaq(id, (tx) =>
      tx.faqTranslation.findMany({ where: { faqId: id }, orderBy: { locale: "asc" } }),
    );
  }
  async translation(id: string) {
    return this.withFaq(id, async (tx) => {
      const row = await tx.faqTranslation.findUnique({
        where: { faqId_locale: { faqId: id, locale: "tr" } },
      });
      if (!row) throw new AppError("Faq translation not found", 404, "NOT_FOUND");
      return row;
    });
  }
  putTranslation(id: string, data: FaqTranslationInput) {
    return this.withFaq(id, async (tx) => {
      const row = await tx.faqTranslation.upsert({
        where: { faqId_locale: { faqId: id, locale: "tr" } },
        create: { faqId: id, ...data },
        update: { question: data.question, answer: data.answer },
      });
      await tx.faq.update({ where: { id }, data: { updatedAt: new Date() } });
      return row;
    });
  }
  async removeTranslation(id: string) {
    await this.withFaq(id, async (tx) => {
      const result = await tx.faqTranslation.deleteMany({ where: { faqId: id, locale: "tr" } });
      if (!result.count) throw new AppError("Faq translation not found", 404, "NOT_FOUND");
      await tx.faq.update({ where: { id }, data: { updatedAt: new Date() } });
    });
  }
}
