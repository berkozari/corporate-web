import {
  revisionHistoryQuerySchema,
  revisionHistoryEntrySchema,
  revisionHistorySchema,
  revisionRestoreSchema,
  revisionArchiveSchema,
  revisionUnpublishSchema,
} from "@corporate-web/contracts";
import { publicationExecutionSchema } from "@corporate-web/contracts";
import { createScheduleOutbox, finishScheduleOutbox } from "./publication-outbox.js";
import { publicationJobSchema, revisionScheduleSchema } from "@corporate-web/contracts";
import { validScheduleTime } from "./publication-job.js";
import { revisionPublishSchema } from "@corporate-web/contracts";
import { projectPublishedSnapshot } from "./revision-projection.js";
import { randomUUID } from "node:crypto";
import {
  canEditRevision,
  getRevisionTransition,
  revisionDetailSchema,
  revisionReplaceSchema,
  revisionTransitionSchema,
  type RevisionSnapshot,
} from "@corporate-web/contracts";
import { Prisma, type PrismaClient } from "../../generated/prisma/client.js";
import { AppError } from "../../utils/app-error.js";
import { lockBlockMedia, assertReadyBlockMedia } from "../page-builder/block-media.js";
import { pageMediaKeys } from "../pages/page-media.policy.js";
import {
  assertRevisionReady,
  legacySnapshotHash,
  normalizeRevisionSnapshot,
} from "./revision-snapshot.js";

function missing(): never {
  throw new AppError("Page or working revision not found", 404, "NOT_FOUND");
}
function conflict(): never {
  throw new AppError(
    "Revision state or version changed; reload before continuing",
    409,
    "REVISION_CONFLICT",
  );
}
function invalid(): never {
  throw new AppError("Invalid revision input", 400, "VALIDATION_ERROR");
}
function mediaOwner(pageId: string, revisionId: string): string {
  return `page:${pageId}:revision:${revisionId}`;
}
function assetIds(snapshot: RevisionSnapshot): string[] {
  return [...new Set(snapshot.mediaReferences.map((ref) => ref.mediaAssetId))].sort();
}
function json(snapshot: RevisionSnapshot): Prisma.InputJsonValue {
  // Each block's data is parsed by its strict registry schema before reaching persistence.
  return snapshot as unknown as Prisma.InputJsonValue;
}
async function lockPage(tx: Prisma.TransactionClient, pageId: string): Promise<void> {
  const rows = await tx.$queryRaw<
    Array<{ id: string }>
  >`SELECT id FROM pages WHERE id = ${pageId}::uuid FOR UPDATE`;
  if (!rows.length) missing();
}
async function working(tx: Prisma.TransactionClient, pageId: string) {
  const rows = await tx.pageRevision.findMany({
    where: { pageId, legacyBaseline: false, archivedAt: null, state: { not: "PUBLISHED" } },
    orderBy: { number: "desc" },
    take: 2,
  });
  if (rows.length > 1) conflict();
  return rows[0];
}
function historyEntry(row: {
  id: string;
  number: number;
  state: string;
  lockVersion: number;
  legacyBaseline: boolean;
  archivedAt: Date | null;
  publishedAt: Date | null;
  createdAt: Date;
}) {
  return revisionHistoryEntrySchema.parse({
    id: row.id,
    number: row.number,
    state: row.state,
    lockVersion: row.lockVersion,
    legacyBaseline: row.legacyBaseline,
    archivedAt: row.archivedAt?.toISOString() ?? null,
    publishedAt: row.publishedAt?.toISOString() ?? null,
    createdAt: row.createdAt.toISOString(),
  });
}
function detail(row: {
  id: string;
  pageId: string;
  number: number;
  state: string;
  lockVersion: number;
  snapshotVersion: number;
  snapshot: unknown;
  scheduledAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}) {
  return revisionDetailSchema.parse({
    id: row.id,
    pageId: row.pageId,
    number: row.number,
    state: row.state,
    lockVersion: row.lockVersion,
    snapshotVersion: row.snapshotVersion,
    snapshot: row.snapshot,
    scheduledAt: row.scheduledAt?.toISOString() ?? null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  });
}
async function setPins(
  tx: Prisma.TransactionClient,
  pageId: string,
  revisionId: string,
  snapshot: RevisionSnapshot,
  verifyOnly = false,
) {
  const ownerKey = mediaOwner(pageId, revisionId);
  const existing = await tx.mediaReference.findMany({
    where: { ownerKey },
    select: { mediaAssetId: true },
  });
  const before = existing.map((ref) => ref.mediaAssetId).sort();
  const next = assetIds(snapshot);
  await lockBlockMedia(tx, [...before, ...next]);
  await assertReadyBlockMedia(tx, next);
  if (verifyOnly) {
    if (before.length !== next.length || before.some((id, index) => id !== next[index])) conflict();
    return;
  }
  const removed = before.filter((id) => !next.includes(id));
  const added = next.filter((id) => !before.includes(id));
  if (removed.length)
    await tx.mediaReference.deleteMany({ where: { ownerKey, mediaAssetId: { in: removed } } });
  if (added.length)
    await tx.mediaReference.createMany({
      data: added.map((mediaAssetId) => ({ ownerKey, mediaAssetId })),
    });
}
function contentFields(row: {
  title: string;
  slug: string;
  body: string;
  seoTitle: string | null;
  seoDescription: string | null;
}) {
  return {
    title: row.title,
    slug: row.slug,
    body: row.body,
    seoTitle: row.seoTitle,
    seoDescription: row.seoDescription,
  };
}
// All legacy mutation paths share the Page lock. Capture current rows, never stale imported baselines.
export async function captureLegacyRevision(tx: Prisma.TransactionClient, pageId: string) {
  const page = await tx.page.findUnique({
    where: { id: pageId },
    include: {
      translations: { orderBy: { locale: "asc" } },
      blocks: {
        orderBy: { position: "asc" },
        take: 101,
        include: { translations: { orderBy: { locale: "asc" } } },
      },
    },
  });
  if (!page) return missing();
  const mediaReferences = await tx.mediaReference.findMany({
    where: {
      OR: [
        { ownerKey: { in: Object.values(pageMediaKeys(pageId)) } },
        { ownerKey: { startsWith: `page:${pageId}:block:` } },
      ],
    },
    select: { ownerKey: true, mediaAssetId: true },
  });
  const snapshot = normalizeRevisionSnapshot(pageId, {
    page: contentFields(page),
    translations: page.translations.map((row) => ({ ...contentFields(row), locale: row.locale })),
    blocks: page.blocks.map((row) => ({
      sourceBlockId: row.id,
      type: row.type,
      position: row.position,
      schemaVersion: row.schemaVersion,
      isEnabled: row.isEnabled,
      data: row.data,
      translations: row.translations.map((translation) => ({
        locale: translation.locale,
        schemaVersion: translation.schemaVersion,
        data: translation.data,
      })),
    })),
    mediaReferences,
  });
  return { snapshot, baseLegacyHash: legacySnapshotHash(snapshot, page.status, page.publishedAt) };
}
async function databaseNow(tx: Prisma.TransactionClient): Promise<Date> {
  const [clock] = await tx.$queryRaw<Array<{ now: Date }>>`SELECT clock_timestamp() AS now`;
  if (!clock) throw new Error("Database clock unavailable");
  return clock.now;
}
function publicationError(error: unknown): never {
  if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
    throw new AppError(
      "Page slug or block identity conflicts with existing content",
      409,
      "REVISION_PROJECTION_CONFLICT",
    );
  }
  throw error;
}

const transaction = { isolationLevel: "ReadCommitted", maxWait: 5000, timeout: 15000 } as const;
export class RevisionService {
  constructor(private readonly db: PrismaClient) {}
  async get(pageId: string) {
    return this.db.$transaction(async (tx) => {
      await lockPage(tx, pageId);
      const row = await working(tx, pageId);
      return row ? detail(row) : missing();
    }, transaction);
  }
  async create(pageId: string, actorId: string) {
    return this.db.$transaction(async (tx) => {
      await lockPage(tx, pageId);
      if (await working(tx, pageId)) conflict();
      const { snapshot, baseLegacyHash } = await captureLegacyRevision(tx, pageId);
      const last = await tx.pageRevision.aggregate({ where: { pageId }, _max: { number: true } });
      const number = (last._max.number ?? 0) + 1;
      const id = randomUUID();
      await setPins(tx, pageId, id, snapshot);
      const row = await tx.pageRevision.create({
        data: {
          id,
          pageId,
          number,
          snapshot: json(snapshot),
          baseLegacyHash,
          createdById: actorId,
        },
      });
      return detail(row);
    }, transaction);
  }
  async replace(pageId: string, input: unknown) {
    const parsed = revisionReplaceSchema.safeParse(input);
    if (!parsed.success) return invalid();
    const snapshot = normalizeRevisionSnapshot(pageId, parsed.data.snapshot);
    return this.db.$transaction(async (tx) => {
      await lockPage(tx, pageId);
      const row = await working(tx, pageId);
      if (
        !row ||
        row.id !== parsed.data.revisionId ||
        row.lockVersion !== parsed.data.expectedVersion ||
        !canEditRevision(row.state)
      )
        return conflict();
      await setPins(tx, pageId, row.id, snapshot);
      return detail(
        await tx.pageRevision.update({
          where: { id: row.id },
          data: { snapshot: json(snapshot), lockVersion: { increment: 1 } },
        }),
      );
    }, transaction);
  }
  async transition(pageId: string, input: unknown, actorId: string) {
    const parsed = revisionTransitionSchema.safeParse(input);
    if (!parsed.success) return invalid();
    const { revisionId, expectedVersion, action, note } = parsed.data;
    return this.db.$transaction(async (tx) => {
      await lockPage(tx, pageId);
      const row = await working(tx, pageId);
      if (!row || row.id !== revisionId || row.lockVersion !== expectedVersion) return conflict();
      const target = getRevisionTransition(row.state, action);
      if (!target) return conflict();
      if (action === "SUBMIT_FOR_REVIEW" || action === "APPROVE") {
        const snapshot = normalizeRevisionSnapshot(pageId, row.snapshot);
        assertRevisionReady(snapshot);
        await setPins(tx, pageId, row.id, snapshot, true);
      }
      const updated = await tx.pageRevision.update({
        where: { id: row.id },
        data: { state: target, lockVersion: { increment: 1 } },
      });
      await tx.publicationEvent.create({
        data: {
          revisionId: row.id,
          actorId,
          action,
          fromState: row.state,
          toState: target,
          revisionVersion: updated.lockVersion,
          note: note ?? null,
        },
      });
      return detail(updated);
    }, transaction);
  }

  // Latest successful workflow publication; may be historical after an unpublish.
  async history(pageId: string, input: unknown) {
    const parsed = revisionHistoryQuerySchema.safeParse(input);
    if (!parsed.success) return invalid();
    const { beforeNumber, limit } = parsed.data;
    return this.db.$transaction(async (tx) => {
      await lockPage(tx, pageId);
      const page = await tx.page.findUniqueOrThrow({
        where: { id: pageId },
        select: { status: true },
      });
      const rows = await tx.pageRevision.findMany({
        where: { pageId, ...(beforeNumber === undefined ? {} : { number: { lt: beforeNumber } }) },
        orderBy: { number: "desc" },
        take: limit + 1,
        select: {
          id: true,
          number: true,
          state: true,
          lockVersion: true,
          legacyBaseline: true,
          archivedAt: true,
          publishedAt: true,
          createdAt: true,
        },
      });
      const items = rows.slice(0, limit).map(historyEntry);
      return revisionHistorySchema.parse({
        pageId,
        pageStatus: page.status,
        items,
        nextBeforeNumber: rows.length > limit ? (items.at(-1)?.number ?? null) : null,
      });
    }, transaction);
  }

  // Restore content, not the historical revision state. All normal approval gates remain.
  async restore(pageId: string, input: unknown, actorId: string) {
    const parsed = revisionRestoreSchema.safeParse(input);
    if (!parsed.success) return invalid();
    return this.db.$transaction(async (tx) => {
      await lockPage(tx, pageId);
      if (await working(tx, pageId)) return conflict();
      const source = await tx.pageRevision.findFirst({
        where: {
          id: parsed.data.sourceRevisionId,
          pageId,
          legacyBaseline: false,
          state: "PUBLISHED",
          archivedAt: null,
        },
      });
      if (!source) return missing();
      const snapshot = normalizeRevisionSnapshot(pageId, source.snapshot);
      assertRevisionReady(snapshot);
      const { baseLegacyHash } = await captureLegacyRevision(tx, pageId);
      await setPins(tx, pageId, source.id, snapshot, true);
      const last = await tx.pageRevision.aggregate({ where: { pageId }, _max: { number: true } });
      const id = randomUUID();
      await setPins(tx, pageId, id, snapshot);
      const row = await tx.pageRevision.create({
        data: {
          id,
          pageId,
          number: (last._max.number ?? 0) + 1,
          snapshot: json(snapshot),
          baseLegacyHash,
          createdById: actorId,
        },
      });
      await tx.publicationEvent.create({
        data: {
          revisionId: id,
          actorId,
          action: "RESTORE_DRAFT",
          fromState: null,
          toState: "DRAFT",
          note: `source:${source.id}; ${parsed.data.note}`,
        },
      });
      return detail(row);
    }, transaction);
  }

  async archive(pageId: string, input: unknown, actorId: string) {
    const parsed = revisionArchiveSchema.safeParse(input);
    if (!parsed.success) return invalid();
    return this.db.$transaction(async (tx) => {
      await lockPage(tx, pageId);
      const row = await working(tx, pageId);
      if (
        !row ||
        row.id !== parsed.data.revisionId ||
        row.lockVersion !== parsed.data.expectedVersion ||
        row.state !== "DRAFT"
      )
        return conflict();
      const now = await databaseNow(tx);
      const updated = await tx.pageRevision.update({
        where: { id: row.id },
        data: { archivedAt: now, lockVersion: { increment: 1 } },
      });
      await tx.publicationEvent.create({
        data: {
          revisionId: row.id,
          actorId,
          action: "ARCHIVE_DRAFT",
          fromState: "DRAFT",
          toState: "DRAFT",
          revisionVersion: updated.lockVersion,
          note: parsed.data.note,
        },
      });
      await tx.pagePreviewToken.updateMany({
        where: { revisionId: row.id, revokedAt: null },
        data: { revokedAt: now },
      });
      return historyEntry(updated);
    }, transaction);
  }

  async unpublish(pageId: string, input: unknown, actorId: string) {
    const parsed = revisionUnpublishSchema.safeParse(input);
    if (!parsed.success) return invalid();
    return this.db.$transaction(async (tx) => {
      await lockPage(tx, pageId);
      if (await working(tx, pageId)) return conflict();
      const page = await tx.page.findUniqueOrThrow({
        where: { id: pageId },
        select: { status: true, publishedAt: true },
      });
      const row = await tx.pageRevision.findFirst({
        where: { pageId, legacyBaseline: false, state: "PUBLISHED" },
        orderBy: { number: "desc" },
      });
      if (
        !row ||
        page.status !== "PUBLISHED" ||
        !page.publishedAt ||
        !row.publishedAt ||
        row.id !== parsed.data.revisionId ||
        row.lockVersion !== parsed.data.expectedVersion ||
        page.publishedAt.getTime() !== row.publishedAt.getTime()
      )
        return conflict();
      const snapshot = normalizeRevisionSnapshot(pageId, row.snapshot);
      const current = await captureLegacyRevision(tx, pageId);
      if (current.baseLegacyHash !== legacySnapshotHash(snapshot, "PUBLISHED", row.publishedAt))
        return conflict();
      await tx.page.update({
        where: { id: pageId },
        data: { status: "DRAFT", publishedAt: null, updatedById: actorId },
      });
      await tx.publicationEvent.create({
        data: {
          revisionId: row.id,
          actorId,
          action: "UNPUBLISH",
          fromState: "PUBLISHED",
          toState: "PUBLISHED",
          revisionVersion: row.lockVersion,
          note: parsed.data.note,
        },
      });
      return { pageId, status: "DRAFT" as const, revisionId: row.id };
    }, transaction);
  }

  async getLatestPublished(pageId: string) {
    return this.db.$transaction(async (tx) => {
      await lockPage(tx, pageId);
      const row = await tx.pageRevision.findFirst({
        where: { pageId, legacyBaseline: false, state: "PUBLISHED" },
        orderBy: { number: "desc" },
      });
      return row ? detail(row) : missing();
    }, transaction);
  }

  async schedule(pageId: string, input: unknown, actorId: string) {
    const parsed = revisionScheduleSchema.safeParse(input);
    if (!parsed.success) return invalid();
    const { revisionId, expectedVersion } = parsed.data;
    const scheduledAt = new Date(parsed.data.scheduledAt);
    return this.db.$transaction(async (tx) => {
      await lockPage(tx, pageId);
      const row = await working(tx, pageId);
      if (
        !row ||
        row.id !== revisionId ||
        row.lockVersion !== expectedVersion ||
        getRevisionTransition(row.state, "SCHEDULE") !== "SCHEDULED"
      )
        return conflict();
      const now = await databaseNow(tx);
      if (!validScheduleTime(scheduledAt, now)) {
        throw new AppError(
          "Schedule must be between 1 second and 365 days in the future",
          400,
          "VALIDATION_ERROR",
        );
      }
      const legacy = await captureLegacyRevision(tx, pageId);
      if (row.baseLegacyHash !== legacy.baseLegacyHash) {
        throw new AppError(
          "The source page changed since the revision was created",
          409,
          "REVISION_SOURCE_CONFLICT",
        );
      }
      const snapshot = normalizeRevisionSnapshot(pageId, row.snapshot);
      assertRevisionReady(snapshot);
      await setPins(tx, pageId, row.id, snapshot, true);
      const updated = await tx.pageRevision.update({
        where: { id: row.id },
        data: {
          state: "SCHEDULED",
          scheduledAt,
          lockVersion: { increment: 1 },
        },
      });
      await tx.publicationEvent.create({
        data: {
          revisionId: row.id,
          actorId,
          action: "SCHEDULE",
          fromState: row.state,
          toState: "SCHEDULED",
          revisionVersion: updated.lockVersion,
          note: scheduledAt.toISOString(),
        },
      });
      await createScheduleOutbox(tx, row.id, updated.lockVersion, scheduledAt, now);
      return detail(updated);
    }, transaction);
  }

  async cancelSchedule(pageId: string, input: unknown, actorId: string) {
    const parsed = revisionPublishSchema.safeParse(input);
    if (!parsed.success) return invalid();
    const { revisionId, expectedVersion } = parsed.data;
    return this.db.$transaction(async (tx) => {
      await lockPage(tx, pageId);
      const row = await working(tx, pageId);
      if (
        !row ||
        row.id !== revisionId ||
        row.lockVersion !== expectedVersion ||
        getRevisionTransition(row.state, "CANCEL_SCHEDULE") !== "APPROVED"
      )
        return conflict();
      const updated = await tx.pageRevision.update({
        where: { id: row.id },
        data: {
          state: "APPROVED",
          scheduledAt: null,
          lockVersion: { increment: 1 },
        },
      });
      await tx.publicationEvent.create({
        data: {
          revisionId: row.id,
          actorId,
          action: "CANCEL_SCHEDULE",
          fromState: row.state,
          toState: "APPROVED",
          revisionVersion: updated.lockVersion,
        },
      });
      await finishScheduleOutbox(tx, row.id, row.lockVersion, "CANCELLED");
      return detail(updated);
    }, transaction);
  }

  async getExecution(pageId: string) {
    return this.db.$transaction(async (tx) => {
      await lockPage(tx, pageId);
      const revision = await working(tx, pageId);
      if (!revision || revision.state !== "SCHEDULED") return missing();
      const row = await tx.publicationOutbox.findUniqueOrThrow({
        where: {
          revisionId_revisionVersion: {
            revisionId: revision.id,
            revisionVersion: revision.lockVersion,
          },
        },
      });
      return publicationExecutionSchema.parse({
        revisionId: row.revisionId,
        revisionVersion: row.revisionVersion,
        scheduledAt: row.scheduledAt.toISOString(),
        dispatchStatus: row.status,
        dispatchAttempts: row.attemptCount,
        dispatchFailures: row.failureCount,
        dispatchErrorCode: row.lastErrorCode,
        executionAttempts: row.executionAttemptCount,
        executionLastAttemptAt: row.executionLastAttemptAt?.toISOString() ?? null,
        executionBlockedAt: row.executionBlockedAt?.toISOString() ?? null,
        executionErrorCode: row.executionErrorCode,
        executionFailureKind: row.executionFailureKind,
      });
    }, transaction);
  }

  // Explicit retry is a new schedule generation, not BullMQ retry() on an old job.
  async retrySchedule(pageId: string, input: unknown, actorId: string) {
    const parsed = revisionScheduleSchema.safeParse(input);
    if (!parsed.success) return invalid();
    const { revisionId, expectedVersion } = parsed.data;
    const scheduledAt = new Date(parsed.data.scheduledAt);
    return this.db.$transaction(async (tx) => {
      await lockPage(tx, pageId);
      const row = await working(tx, pageId);
      if (
        !row ||
        row.id !== revisionId ||
        row.lockVersion !== expectedVersion ||
        row.state !== "SCHEDULED"
      )
        return conflict();
      const old = await tx.publicationOutbox.findUniqueOrThrow({
        where: { revisionId_revisionVersion: { revisionId, revisionVersion: expectedVersion } },
      });
      if (!old.executionBlockedAt || (old.status !== "PENDING" && old.status !== "DISPATCHED"))
        return conflict();
      const now = await databaseNow(tx);
      if (!validScheduleTime(scheduledAt, now))
        throw new AppError(
          "Schedule must be between 1 second and 365 days in the future",
          400,
          "VALIDATION_ERROR",
        );
      const actors = await tx.$queryRaw<
        Array<{ id: string }>
      >`SELECT id FROM users WHERE id = ${actorId}::uuid AND role::text = 'ADMIN' AND is_active FOR SHARE`;
      if (!actors.length)
        throw new AppError(
          "Scheduling actor is no longer authorized",
          409,
          "REVISION_SCHEDULER_UNAVAILABLE",
        );
      const legacy = await captureLegacyRevision(tx, pageId);
      if (row.baseLegacyHash !== legacy.baseLegacyHash)
        throw new AppError(
          "The source page changed since the revision was created",
          409,
          "REVISION_SOURCE_CONFLICT",
        );
      const snapshot = normalizeRevisionSnapshot(pageId, row.snapshot);
      assertRevisionReady(snapshot);
      await setPins(tx, pageId, row.id, snapshot, true);
      const cancelled = await tx.pageRevision.update({
        where: { id: row.id },
        data: { state: "APPROVED", scheduledAt: null, lockVersion: { increment: 1 } },
      });
      await tx.publicationEvent.create({
        data: {
          revisionId,
          actorId,
          action: "CANCEL_SCHEDULE",
          fromState: "SCHEDULED",
          toState: "APPROVED",
          revisionVersion: cancelled.lockVersion,
          note: "Manual execution recovery",
        },
      });
      await finishScheduleOutbox(tx, revisionId, expectedVersion, "CANCELLED");
      const updated = await tx.pageRevision.update({
        where: { id: row.id },
        data: { state: "SCHEDULED", scheduledAt, lockVersion: { increment: 1 } },
      });
      await tx.publicationEvent.create({
        data: {
          revisionId,
          actorId,
          action: "SCHEDULE",
          fromState: "APPROVED",
          toState: "SCHEDULED",
          revisionVersion: updated.lockVersion,
          note: scheduledAt.toISOString(),
        },
      });
      await createScheduleOutbox(tx, revisionId, updated.lockVersion, scheduledAt, now);
      return detail(updated);
    }, transaction);
  }

  // A job is only a wakeup signal. All authority comes from the locked database rows.
  async executeScheduled(
    input: unknown,
    executionAttempt?: number,
  ): Promise<"published" | "stale" | "not-due"> {
    const parsed = publicationJobSchema.safeParse(input);
    if (!parsed.success) return invalid();
    const { pageId, revisionId, expectedVersion } = parsed.data;
    try {
      return await this.db.$transaction(async (tx): Promise<"published" | "stale" | "not-due"> => {
        const pages = await tx.$queryRaw<
          Array<{ id: string }>
        >`SELECT id FROM pages WHERE id = ${pageId}::uuid FOR UPDATE`;
        if (!pages.length) return "stale";
        const row = await working(tx, pageId);
        if (
          !row ||
          row.id !== revisionId ||
          row.lockVersion !== expectedVersion ||
          row.state !== "SCHEDULED"
        )
          return "stale";
        if (!row.scheduledAt) return conflict();
        const outbox = await tx.publicationOutbox.findUniqueOrThrow({
          where: { revisionId_revisionVersion: { revisionId, revisionVersion: expectedVersion } },
        });
        if (
          outbox.executionBlockedAt ||
          (outbox.status !== "PENDING" && outbox.status !== "DISPATCHED")
        )
          return "stale";
        if (outbox.scheduledAt.getTime() !== row.scheduledAt.getTime()) return conflict();
        if (executionAttempt !== undefined && outbox.executionAttemptCount !== executionAttempt)
          return "stale";
        if (row.scheduledAt > (await databaseNow(tx))) return "not-due";
        const event = await tx.publicationEvent.findFirst({
          where: {
            revisionId,
            revisionVersion: expectedVersion,
            action: "SCHEDULE",
          },
          select: { actorId: true },
        });
        if (!event?.actorId)
          throw new AppError("Scheduling actor unavailable", 409, "REVISION_SCHEDULER_UNAVAILABLE");
        const actorId = event.actorId;
        const actors = await tx.$queryRaw<
          Array<{ id: string }>
        >`SELECT id FROM users WHERE id = ${actorId}::uuid AND role::text = 'ADMIN' AND is_active FOR SHARE`;
        if (!actors.length)
          throw new AppError(
            "Scheduling actor is no longer authorized",
            409,
            "REVISION_SCHEDULER_UNAVAILABLE",
          );
        await this.publishLocked(tx, pageId, row, actorId, "EXECUTE_SCHEDULE");
        return "published";
      }, transaction);
    } catch (error) {
      return publicationError(error);
    }
  }

  async publish(pageId: string, input: unknown, actorId: string) {
    const parsed = revisionPublishSchema.safeParse(input);
    if (!parsed.success) return invalid();
    const { revisionId, expectedVersion } = parsed.data;
    try {
      return await this.db.$transaction(async (tx) => {
        await lockPage(tx, pageId);
        const row = await working(tx, pageId);
        if (
          !row ||
          row.id !== revisionId ||
          row.lockVersion !== expectedVersion ||
          getRevisionTransition(row.state, "PUBLISH_NOW") !== "PUBLISHED"
        )
          return conflict();
        return this.publishLocked(tx, pageId, row, actorId, "PUBLISH_NOW");
      }, transaction);
    } catch (error) {
      return publicationError(error);
    }
  }

  private async publishLocked(
    tx: Prisma.TransactionClient,
    pageId: string,
    row: NonNullable<Awaited<ReturnType<typeof working>>>,
    actorId: string,
    action: "PUBLISH_NOW" | "EXECUTE_SCHEDULE",
  ) {
    if (getRevisionTransition(row.state, action) !== "PUBLISHED") return conflict();
    const legacy = await captureLegacyRevision(tx, pageId);
    if (row.baseLegacyHash !== legacy.baseLegacyHash) {
      throw new AppError(
        "The source page changed since the revision was created",
        409,
        "REVISION_SOURCE_CONFLICT",
      );
    }
    const snapshot = normalizeRevisionSnapshot(pageId, row.snapshot);
    assertRevisionReady(snapshot);
    await lockBlockMedia(tx, [...assetIds(legacy.snapshot), ...assetIds(snapshot)]);
    await setPins(tx, pageId, row.id, snapshot, true);
    const publishedAt = await databaseNow(tx);
    await projectPublishedSnapshot(tx, pageId, snapshot, actorId, publishedAt);
    const updated = await tx.pageRevision.update({
      where: { id: row.id },
      data: {
        state: "PUBLISHED",
        scheduledAt: null,
        publishedAt,
        lockVersion: { increment: 1 },
      },
    });
    await tx.publicationEvent.create({
      data: {
        revisionId: row.id,
        actorId,
        action,
        fromState: row.state,
        toState: "PUBLISHED",
        revisionVersion: updated.lockVersion,
      },
    });
    if (action === "EXECUTE_SCHEDULE")
      await finishScheduleOutbox(tx, row.id, row.lockVersion, "COMPLETED");
    return detail(updated);
  }
}
