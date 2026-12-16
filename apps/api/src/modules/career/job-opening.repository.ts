import {
  jobOpeningAdminDetailSchema,
  jobOpeningAdminSummarySchema,
  publicJobOpeningDetailSchema,
  publicJobOpeningSummarySchema,
  type CreateJobOpeningInput,
  type ReplaceJobOpening,
  type ReplaceJobOpeningTranslation,
  type JobOpeningStatusCommand,
  type JobOpeningAdminListQuery,
  type PublicJobOpeningListQuery,
} from "@corporate-web/contracts";
import { Prisma, type PrismaClient } from "../../generated/prisma/client.js";
import { AppError } from "../../utils/app-error.js";
import { assertJobOpeningTransition, isJobOpeningReady } from "./job-opening-policy.js";

const contentSelect = {
  title: true,
  slug: true,
  department: true,
  location: true,
  summary: true,
  description: true,
} as const;
const summarySelect = {
  id: true,
  title: true,
  slug: true,
  department: true,
  location: true,
  summary: true,
  employmentType: true,
  workplaceType: true,
  applicationDeadline: true,
  publishedAt: true,
  status: true,
  version: true,
  createdAt: true,
  updatedAt: true,
} satisfies Prisma.JobOpeningSelect;
const detailSelect = {
  ...summarySelect,
  description: true,
  translations: { where: { locale: "tr" }, select: { ...contentSelect, locale: true } },
} satisfies Prisma.JobOpeningSelect;
type Row = Prisma.JobOpeningGetPayload<{ select: typeof detailSelect }>;
const missing = () => new AppError("Job opening not found", 404, "JOB_NOT_FOUND");
const conflict = () =>
  new AppError("Job opening changed; reload before retrying", 409, "JOB_VERSION_CONFLICT");
const draftOnly = () =>
  new AppError("Only draft jobs may be edited or deleted", 409, "JOB_NOT_DRAFT");
function content(row: Pick<Row, keyof typeof contentSelect>) {
  return {
    title: row.title,
    slug: row.slug,
    department: row.department,
    location: row.location,
    summary: row.summary,
    description: row.description,
  };
}
function shared(
  row: Pick<Row, "id" | "employmentType" | "workplaceType" | "applicationDeadline" | "publishedAt">,
) {
  return {
    id: row.id,
    employmentType: row.employmentType,
    workplaceType: row.workplaceType,
    applicationDeadline: row.applicationDeadline?.toISOString() ?? null,
    publishedAt: row.publishedAt?.toISOString() ?? null,
  };
}
function admin(row: Row) {
  const tr = row.translations[0];
  return jobOpeningAdminDetailSchema.parse({
    ...shared(row),
    ...content(row),
    status: row.status,
    version: row.version,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    translation: tr ? { ...content(tr), locale: tr.locale } : null,
  });
}
function page<T>(items: T[], total: number, query: { page: number; limit: number }) {
  const totalPages = Math.ceil(total / query.limit);
  return {
    items,
    pagination: {
      page: query.page,
      limit: query.limit,
      total,
      totalPages,
      hasNextPage: query.page < totalPages,
      hasPreviousPage: query.page > 1,
    },
  };
}
function data(input: CreateJobOpeningInput) {
  return {
    ...content(input),
    employmentType: input.employmentType,
    workplaceType: input.workplaceType,
    applicationDeadline:
      input.applicationDeadline === null ? null : new Date(input.applicationDeadline),
  };
}
function filters(
  query: Pick<JobOpeningAdminListQuery, "employmentType" | "workplaceType">,
): Prisma.JobOpeningWhereInput {
  return {
    ...(query.employmentType ? { employmentType: query.employmentType } : {}),
    ...(query.workplaceType ? { workplaceType: query.workplaceType } : {}),
  };
}
function ready(row: Row, now: Date) {
  const tr = row.translations[0];
  return !!tr && isJobOpeningReady(content(row), content(tr), row.applicationDeadline, now);
}
function publicItem(row: Row, locale: "en" | "tr", now: Date) {
  const tr = row.translations[0];
  if (
    row.status !== "PUBLISHED" ||
    !row.publishedAt ||
    row.publishedAt > now ||
    !tr ||
    !ready(row, now)
  )
    throw new AppError("Job opening unavailable", 503, "JOB_PUBLICATION_INVALID");
  return publicJobOpeningDetailSchema.parse({
    ...shared(row),
    ...content(locale === "en" ? row : tr),
    locale,
    alternateSlug: locale === "en" ? tr.slug : row.slug,
  });
}
function liveWhere(now: Date): Prisma.JobOpeningWhereInput {
  return {
    status: "PUBLISHED",
    publishedAt: { lte: now },
    OR: [{ applicationDeadline: null }, { applicationDeadline: { gt: now } }],
    summary: { not: "" },
    description: { not: "" },
    translations: { some: { locale: "tr", summary: { not: "" }, description: { not: "" } } },
  };
}
async function current(tx: Prisma.TransactionClient, id: string, version: number) {
  const row = await tx.jobOpening.findUnique({ where: { id }, select: detailSelect });
  if (!row) throw missing();
  if (row.version !== version) throw conflict();
  return row;
}
async function cas(
  tx: Prisma.TransactionClient,
  row: Row,
  changes: Prisma.JobOpeningUpdateManyMutationInput,
) {
  const updated = await tx.jobOpening.updateMany({
    where: { id: row.id, version: row.version, status: row.status },
    data: { ...changes, version: { increment: 1 } },
  });
  if (updated.count !== 1) throw conflict();
}
export class JobOpeningRepository {
  constructor(private readonly db: PrismaClient) {}
  async list(query: JobOpeningAdminListQuery) {
    const where = { ...filters(query), ...(query.status ? { status: query.status } : {}) };
    const [total, rows] = await this.db.$transaction(
      [
        this.db.jobOpening.count({ where }),
        this.db.jobOpening.findMany({
          where,
          select: summarySelect,
          orderBy: [{ createdAt: "desc" }, { id: "asc" }],
          skip: (query.page - 1) * query.limit,
          take: query.limit,
        }),
      ],
      { isolationLevel: "RepeatableRead" },
    );
    return page(
      rows.map((row) =>
        jobOpeningAdminSummarySchema.parse({
          ...row,
          ...shared(row),
          createdAt: row.createdAt.toISOString(),
          updatedAt: row.updatedAt.toISOString(),
        }),
      ),
      total,
      query,
    );
  }
  async detail(id: string) {
    const row = await this.db.jobOpening.findUnique({ where: { id }, select: detailSelect });
    if (!row) throw missing();
    return admin(row);
  }
  async create(input: CreateJobOpeningInput) {
    return admin(await this.db.jobOpening.create({ data: data(input), select: detailSelect }));
  }
  private mutate(
    id: string,
    version: number,
    action: (tx: Prisma.TransactionClient, row: Row) => Promise<void>,
  ) {
    return this.db
      .$transaction(
        async (tx) => {
          const row = await current(tx, id, version);
          await action(tx, row);
          return admin(
            await tx.jobOpening.findUniqueOrThrow({ where: { id }, select: detailSelect }),
          );
        },
        { isolationLevel: "ReadCommitted" },
      )
      .catch((error: unknown) => {
        if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2034")
          throw conflict();
        throw error;
      });
  }
  replace(id: string, input: ReplaceJobOpening) {
    return this.mutate(id, input.expectedVersion, async (tx, row) => {
      if (row.status !== "DRAFT") throw draftOnly();
      await cas(tx, row, data(input));
    });
  }
  translation(id: string, input: ReplaceJobOpeningTranslation) {
    return this.mutate(id, input.expectedVersion, async (tx, row) => {
      if (row.status !== "DRAFT") throw draftOnly();
      await cas(tx, row, {});
      const fields = content(input);
      await tx.jobOpeningTranslation.upsert({
        where: { jobId_locale: { jobId: id, locale: "tr" } },
        create: { jobId: id, locale: "tr", ...fields },
        update: fields,
      });
    });
  }
  removeTranslation(id: string, version: number) {
    return this.mutate(id, version, async (tx, row) => {
      if (row.status !== "DRAFT") throw draftOnly();
      if (!row.translations.length) throw missing();
      await cas(tx, row, {});
      await tx.jobOpeningTranslation.delete({
        where: { jobId_locale: { jobId: id, locale: "tr" } },
      });
    });
  }
  status(id: string, input: JobOpeningStatusCommand) {
    return this.mutate(id, input.expectedVersion, async (tx, row) => {
      assertJobOpeningTransition(row.status, input.status);
      const now = new Date();
      if (input.status === "PUBLISHED" && !ready(row, now))
        throw new AppError(
          "Complete both locales and verify the application deadline",
          409,
          "JOB_PUBLICATION_NOT_READY",
        );
      await cas(tx, row, {
        status: input.status,
        publishedAt: input.status === "PUBLISHED" ? now : null,
      });
    });
  }
  async remove(id: string, version: number) {
    await this.db.$transaction(
      async (tx) => {
        const row = await current(tx, id, version);
        if (row.status !== "DRAFT") throw draftOnly();
        const deleted = await tx.jobOpening.deleteMany({
          where: { id, version, status: "DRAFT", applications: { none: {} } },
        });
        if (deleted.count !== 1)
          throw new AppError("Job changed or has applications", 409, "JOB_DELETE_CONFLICT");
      },
      { isolationLevel: "ReadCommitted" },
    );
  }
  async publicList(query: PublicJobOpeningListQuery) {
    const now = new Date();
    const where = { ...liveWhere(now), ...filters(query) };
    const [total, rows] = await this.db.$transaction(
      [
        this.db.jobOpening.count({ where }),
        this.db.jobOpening.findMany({
          where,
          select: detailSelect,
          orderBy: [{ publishedAt: "desc" }, { id: "asc" }],
          skip: (query.page - 1) * query.limit,
          take: query.limit,
        }),
      ],
      { isolationLevel: "RepeatableRead" },
    );
    return page(
      rows.map((row) => {
        const { description: _description, ...item } = publicItem(row, query.locale, now);
        return publicJobOpeningSummarySchema.parse(item);
      }),
      total,
      query,
    );
  }
  async publicDetail(locale: "en" | "tr", slug: string) {
    const now = new Date();
    const where: Prisma.JobOpeningWhereInput = {
      AND: [
        liveWhere(now),
        locale === "en" ? { slug } : { translations: { some: { locale: "tr", slug } } },
      ],
    };
    const row = await this.db.$transaction(
      (tx) => tx.jobOpening.findFirst({ where, select: detailSelect }),
      { isolationLevel: "RepeatableRead" },
    );
    if (!row || !ready(row, now)) throw missing();
    return publicItem(row, locale, now);
  }
}
