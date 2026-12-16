import type {
  ContactManagementListQuery,
  ContactManagementPageQuery,
  ContactStatusCommand,
} from "@corporate-web/contracts";
import {
  contactManagementSummarySchema,
  contactManagementDetailSchema,
  contactManagementNoteSchema,
  contactManagementEventSchema,
} from "@corporate-web/contracts";
import { Prisma, type PrismaClient } from "../../generated/prisma/client.js";
import { AppError } from "../../utils/app-error.js";
import { assertContactTransition } from "./contact-status-policy.js";

const summarySelect = {
  id: true,
  fullName: true,
  subject: true,
  locale: true,
  status: true,
  version: true,
  createdAt: true,
  updatedAt: true,
} satisfies Prisma.ContactSubmissionSelect;
const detailSelect = {
  ...summarySelect,
  email: true,
  phone: true,
  message: true,
  privacyNoticeVersion: true,
  privacyAcknowledgedAt: true,
} satisfies Prisma.ContactSubmissionSelect;
const noteSelect = {
  id: true,
  submissionId: true,
  authorId: true,
  body: true,
  createdAt: true,
} satisfies Prisma.ContactSubmissionNoteSelect;
const eventSelect = {
  id: true,
  submissionId: true,
  actorId: true,
  fromStatus: true,
  toStatus: true,
  version: true,
  createdAt: true,
} satisfies Prisma.ContactSubmissionEventSelect;
function missing() {
  return new AppError("Contact submission not found", 404, "CONTACT_NOT_FOUND");
}
function conflict() {
  return new AppError(
    "Contact submission changed; reload before retrying",
    409,
    "CONTACT_VERSION_CONFLICT",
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
async function requireSubmission(tx: Prisma.TransactionClient, id: string) {
  if (!(await tx.contactSubmission.findUnique({ where: { id }, select: { id: true } })))
    throw missing();
}
export class ContactManagementRepository {
  constructor(private readonly db: PrismaClient) {}
  async list(query: ContactManagementListQuery) {
    const where: Prisma.ContactSubmissionWhereInput = {
      ...(query.status === undefined ? {} : { status: query.status }),
      ...(query.locale === undefined ? {} : { locale: query.locale }),
    };
    const [total, rows] = await this.db.$transaction(
      [
        this.db.contactSubmission.count({ where }),
        this.db.contactSubmission.findMany({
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
      rows.map((row) => contactManagementSummarySchema.parse(dates(row))),
      total,
      query,
    );
  }
  async detail(id: string) {
    const row = await this.db.contactSubmission.findUnique({ where: { id }, select: detailSelect });
    if (!row) throw missing();
    return contactManagementDetailSchema.parse({
      ...dates(row),
      privacyAcknowledgedAt: row.privacyAcknowledgedAt.toISOString(),
    });
  }
  async changeStatus(id: string, actorId: string, command: ContactStatusCommand) {
    try {
      return await this.db.$transaction(
        async (tx) => {
          const current = await tx.contactSubmission.findUnique({
            where: { id },
            select: { status: true, version: true },
          });
          if (!current) throw missing();
          if (current.version !== command.expectedVersion) throw conflict();
          assertContactTransition(current.status, command.status);
          const updated = await tx.contactSubmission.updateMany({
            where: { id, version: command.expectedVersion, status: current.status },
            data: { status: command.status, version: { increment: 1 } },
          });
          if (updated.count !== 1) throw conflict();
          await tx.contactSubmissionEvent.create({
            data: {
              submissionId: id,
              actorId,
              fromStatus: current.status,
              toStatus: command.status,
              version: command.expectedVersion + 1,
            },
            select: { id: true },
          });
          const row = await tx.contactSubmission.findUniqueOrThrow({
            where: { id },
            select: detailSelect,
          });
          return contactManagementDetailSchema.parse({
            ...dates(row),
            privacyAcknowledgedAt: row.privacyAcknowledgedAt.toISOString(),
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
  notes(id: string, query: ContactManagementPageQuery) {
    return this.db.$transaction(
      async (tx) => {
        await requireSubmission(tx, id);
        const where = { submissionId: id };
        const total = await tx.contactSubmissionNote.count({ where });
        const rows = await tx.contactSubmissionNote.findMany({
          where,
          select: noteSelect,
          orderBy: [{ createdAt: "desc" }, { id: "asc" }],
          skip: (query.page - 1) * query.limit,
          take: query.limit,
        });
        return pageResult(
          rows.map((row) => contactManagementNoteSchema.parse(created(row))),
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
        await requireSubmission(tx, id);
        const row = await tx.contactSubmissionNote.create({
          data: { submissionId: id, authorId: actorId, body },
          select: noteSelect,
        });
        return contactManagementNoteSchema.parse(created(row));
      },
      { isolationLevel: "ReadCommitted" },
    );
  }
  events(id: string, query: ContactManagementPageQuery) {
    return this.db.$transaction(
      async (tx) => {
        await requireSubmission(tx, id);
        const where = { submissionId: id };
        const total = await tx.contactSubmissionEvent.count({ where });
        const rows = await tx.contactSubmissionEvent.findMany({
          where,
          select: eventSelect,
          orderBy: { version: "desc" },
          skip: (query.page - 1) * query.limit,
          take: query.limit,
        });
        return pageResult(
          rows.map((row) => contactManagementEventSchema.parse(created(row))),
          total,
          query,
        );
      },
      { isolationLevel: "RepeatableRead" },
    );
  }
}
