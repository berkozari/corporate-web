import { readCleanCareerCv } from "./career-cv-storage.js";
import type {
  JobApplicationListQuery,
  ContactManagementPageQuery,
  JobApplicationStatusCommand,
} from "@corporate-web/contracts";
import {
  jobApplicationSummarySchema,
  jobApplicationDetailSchema,
  jobApplicationNoteSchema,
  jobApplicationEventSchema,
} from "@corporate-web/contracts";
import { Prisma, type PrismaClient } from "../../generated/prisma/client.js";
import { AppError } from "../../utils/app-error.js";
import { assertJobApplicationTransition } from "./job-application-policy.js";

const summarySelect = {
  id: true,
  jobId: true,
  locale: true,
  status: true,
  version: true,
  createdAt: true,
  updatedAt: true,
} satisfies Prisma.JobApplicationSelect;
const detailSelect = {
  ...summarySelect,
  fullName: true,
  email: true,
  phone: true,
  coverLetter: true,
  privacyNoticeVersion: true,
  privacyAcknowledgedAt: true,
  document: { select: { status: true, sizeBytes: true, scannedAt: true } },
} satisfies Prisma.JobApplicationSelect;
const noteSelect = {
  id: true,
  applicationId: true,
  authorId: true,
  body: true,
  createdAt: true,
} satisfies Prisma.JobApplicationNoteSelect;
const eventSelect = {
  id: true,
  applicationId: true,
  actorId: true,
  fromStatus: true,
  toStatus: true,
  version: true,
  createdAt: true,
} satisfies Prisma.JobApplicationEventSelect;
function missing() {
  return new AppError("Job application not found", 404, "APPLICATION_NOT_FOUND");
}
function conflict() {
  return new AppError(
    "Job application changed; reload before retrying",
    409,
    "APPLICATION_VERSION_CONFLICT",
  );
}
function pageResult<T>(items: T[], total: number, query: ContactManagementPageQuery) {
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
const dates = <T extends { createdAt: Date; updatedAt: Date }>(row: T) => ({
  ...row,
  createdAt: row.createdAt.toISOString(),
  updatedAt: row.updatedAt.toISOString(),
});
const created = <T extends { createdAt: Date }>(row: T) => ({
  ...row,
  createdAt: row.createdAt.toISOString(),
});
async function requireApplication(tx: Prisma.TransactionClient, id: string) {
  if (!(await tx.jobApplication.findUnique({ where: { id }, select: { id: true } })))
    throw missing();
}
export class JobApplicationManagementRepository {
  constructor(private readonly db: PrismaClient) {}
  async list(query: JobApplicationListQuery) {
    const where: Prisma.JobApplicationWhereInput = {
      ...(query.jobId === undefined ? {} : { jobId: query.jobId }),
      ...(query.status === undefined ? {} : { status: query.status }),
      ...(query.locale === undefined ? {} : { locale: query.locale }),
    };
    const [total, rows] = await this.db.$transaction(
      [
        this.db.jobApplication.count({ where }),
        this.db.jobApplication.findMany({
          where,
          select: summarySelect,
          orderBy: [{ createdAt: "desc" }, { id: "asc" }],
          skip: (query.page - 1) * query.limit,
          take: query.limit,
        }),
      ],
      { isolationLevel: "RepeatableRead" },
    );
    return pageResult(
      rows.map((row) => jobApplicationSummarySchema.parse(dates(row))),
      total,
      query,
    );
  }
  async detail(id: string) {
    const row = await this.db.jobApplication.findUnique({ where: { id }, select: detailSelect });
    if (!row) throw missing();
    return jobApplicationDetailSchema.parse({
      ...dates(row),
      privacyAcknowledgedAt: row.privacyAcknowledgedAt.toISOString(),
      document: row.document
        ? { ...row.document, scannedAt: row.document.scannedAt?.toISOString() ?? null }
        : null,
    });
  }
  async changeStatus(id: string, actorId: string, command: JobApplicationStatusCommand) {
    try {
      return await this.db.$transaction(
        async (tx) => {
          const current = await tx.jobApplication.findUnique({
            where: { id },
            select: { status: true, version: true },
          });
          if (!current) throw missing();
          if (current.version !== command.expectedVersion) throw conflict();
          assertJobApplicationTransition(current.status, command.status);
          const updated = await tx.jobApplication.updateMany({
            where: { id, version: command.expectedVersion, status: current.status },
            data: { status: command.status, version: { increment: 1 } },
          });
          if (updated.count !== 1) throw conflict();
          await tx.jobApplicationEvent.create({
            data: {
              applicationId: id,
              actorId,
              fromStatus: current.status,
              toStatus: command.status,
              version: command.expectedVersion + 1,
            },
            select: { id: true },
          });
          const row = await tx.jobApplication.findUniqueOrThrow({
            where: { id },
            select: detailSelect,
          });
          return jobApplicationDetailSchema.parse({
            ...dates(row),
            privacyAcknowledgedAt: row.privacyAcknowledgedAt.toISOString(),
            document: row.document
              ? { ...row.document, scannedAt: row.document.scannedAt?.toISOString() ?? null }
              : null,
          });
        },
        { isolationLevel: "ReadCommitted" },
      );
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        ["P2002", "P2034"].includes(error.code)
      )
        throw conflict();
      throw error;
    }
  }
  async download(id: string) {
    const row = await this.db.jobApplicationDocument.findUnique({ where: { applicationId: id } });
    if (!row) throw missing();
    const bytes = await readCleanCareerCv(row);
    // Recheck the scan state and checksum before delivering the buffered response.
    const current = await this.db.jobApplicationDocument.findUnique({
      where: { applicationId: id },
    });
    if (
      !current ||
      current.id !== row.id ||
      current.status !== "CLEAN" ||
      current.scannedAt === null ||
      current.checksumSha256 !== row.checksumSha256 ||
      current.storageKey !== row.storageKey ||
      current.sizeBytes !== row.sizeBytes ||
      current.mimeType !== row.mimeType
    )
      throw new AppError("CV unavailable", 409, "CAREER_CV_NOT_CLEAN");
    return bytes;
  }
  notes(id: string, query: ContactManagementPageQuery) {
    return this.db.$transaction(
      async (tx) => {
        await requireApplication(tx, id);
        const where = { applicationId: id };
        const total = await tx.jobApplicationNote.count({ where });
        const rows = await tx.jobApplicationNote.findMany({
          where,
          select: noteSelect,
          orderBy: [{ createdAt: "desc" }, { id: "asc" }],
          skip: (query.page - 1) * query.limit,
          take: query.limit,
        });
        return pageResult(
          rows.map((row) => jobApplicationNoteSchema.parse(created(row))),
          total,
          query,
        );
      },
      { isolationLevel: "RepeatableRead" },
    );
  }
  async addNote(id: string, actorId: string, body: string) {
    return this.db.$transaction(
      async (tx) => {
        await requireApplication(tx, id);
        const row = await tx.jobApplicationNote.create({
          data: { applicationId: id, authorId: actorId, body },
          select: noteSelect,
        });
        return jobApplicationNoteSchema.parse(created(row));
      },
      { isolationLevel: "ReadCommitted" },
    );
  }
  events(id: string, query: ContactManagementPageQuery) {
    return this.db.$transaction(
      async (tx) => {
        await requireApplication(tx, id);
        const where = { applicationId: id };
        const total = await tx.jobApplicationEvent.count({ where });
        const rows = await tx.jobApplicationEvent.findMany({
          where,
          select: eventSelect,
          orderBy: { version: "desc" },
          skip: (query.page - 1) * query.limit,
          take: query.limit,
        });
        return pageResult(
          rows.map((row) => jobApplicationEventSchema.parse(created(row))),
          total,
          query,
        );
      },
      { isolationLevel: "RepeatableRead" },
    );
  }
}
