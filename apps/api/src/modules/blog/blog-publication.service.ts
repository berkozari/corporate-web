import { randomUUID } from "node:crypto";
import {
  blogPublicationCommandSchema,
  blogPublicationSnapshotSchema,
  blogRevisionSummarySchema,
  type BlogPublicationCommand,
  type BlogPublicationStatus,
} from "@corporate-web/contracts";
import { Prisma, type PrismaClient } from "../../generated/prisma/client.js";
import { AppError } from "../../utils/app-error.js";
import { attachMediaReference } from "../media/media-deletion.js";
import { blogAuthorMediaKey, blogPostMediaKey, currentBlogMedia } from "./blog-media.js";
import {
  blogRevisionMediaKey,
  checkBlogSnapshot,
  hashBlogSource,
} from "./blog-publication-policy.js";

const conflict = (message: string, code = "BLOG_PUBLICATION_CONFLICT") =>
  new AppError(message, 409, code);
const missing = () => new AppError("Blog post not found", 404, "NOT_FOUND");
function content(row: {
  title: string;
  slug: string;
  excerpt: string;
  body: Prisma.JsonValue;
  seoTitle: string | null;
  seoDescription: string | null;
}) {
  return {
    title: row.title,
    slug: row.slug,
    excerpt: row.excerpt,
    body: row.body,
    seoTitle: row.seoTitle,
    seoDescription: row.seoDescription,
  };
}
function taxonomy(row: {
  id: string;
  name: string;
  slug: string;
  description: string;
  translations: { name: string; slug: string; description: string }[];
}) {
  const fields = (value: { name: string; slug: string; description: string }) => ({
    name: value.name,
    slug: value.slug,
    description: value.description,
  });
  return {
    id: row.id,
    en: fields(row),
    tr: row.translations[0] ? fields(row.translations[0]) : null,
  };
}
async function readSource(tx: Prisma.TransactionClient, postId: string) {
  const post = await tx.blogPost.findUnique({
    where: { id: postId },
    include: {
      author: true,
      translations: { where: { locale: "tr" } },
      categories: {
        orderBy: { categoryId: "asc" },
        take: 101,
        include: { category: { include: { translations: { where: { locale: "tr" } } } } },
      },
      tags: {
        orderBy: { tagId: "asc" },
        take: 101,
        include: { tag: { include: { translations: { where: { locale: "tr" } } } } },
      },
    },
  });
  if (!post) throw missing();
  const source = {
    schemaVersion: 1,
    en: content(post),
    tr: post.translations[0] ? content(post.translations[0]) : null,
    author: {
      id: post.author.id,
      displayName: post.author.displayName,
      slug: post.author.slug,
      isActive: post.author.isActive,
      photoMediaId: await currentBlogMedia(tx, blogAuthorMediaKey(post.authorId)),
    },
    coverMediaId: await currentBlogMedia(tx, blogPostMediaKey(postId)),
    isFeatured: post.isFeatured,
    categories: post.categories.map((row) => taxonomy(row.category)),
    tags: post.tags.map((row) => taxonomy(row.tag)),
  };
  const checked = checkBlogSnapshot(source);
  return { sourceHash: hashBlogSource(checked.snapshot ?? { invalid: true }), ...checked };
}
const summarySelect = {
  id: true,
  number: true,
  state: true,
  version: true,
  sourceHash: true,
  createdAt: true,
  updatedAt: true,
  publishedAt: true,
  retiredAt: true,
  createdById: true,
  approvedById: true,
  publishedById: true,
  withdrawnById: true,
  retiredById: true,
} satisfies Prisma.BlogRevisionSelect;
type SummaryRow = Prisma.BlogRevisionGetPayload<{ select: typeof summarySelect }>;
function summary(row: SummaryRow) {
  const {
    id,
    number,
    state,
    version,
    sourceHash,
    createdById,
    approvedById,
    publishedById,
    withdrawnById,
    retiredById,
  } = row;
  return blogRevisionSummarySchema.parse({
    id,
    number,
    state,
    version,
    sourceHash,
    createdById,
    approvedById,
    publishedById,
    withdrawnById,
    retiredById,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    publishedAt: row.publishedAt?.toISOString() ?? null,
    retiredAt: row.retiredAt?.toISOString() ?? null,
  });
}
async function liveRevision(tx: Prisma.TransactionClient, postId: string) {
  const rows = await tx.blogPublishedLocale.findMany({
    where: { postId },
    include: { revision: { select: summarySelect } },
    orderBy: { locale: "asc" },
  });
  if (!rows.length) return null;
  const first = rows[0];
  const second = rows[1];
  if (
    !first ||
    !second ||
    rows.length !== 2 ||
    first.locale !== "en" ||
    second.locale !== "tr" ||
    first.revisionId !== second.revisionId ||
    first.revision.state !== "PUBLISHED" ||
    first.revision.retiredAt !== null
  )
    throw new Error("Inconsistent blog publication projection");
  return first.revision;
}
async function status(
  tx: Prisma.TransactionClient,
  postId: string,
): Promise<BlogPublicationStatus> {
  const draft = await readSource(tx, postId);
  const working = await tx.blogRevision.findUnique({
    where: { postId_workingSlot: { postId, workingSlot: 0 } },
    select: { ...summarySelect, snapshot: true },
  });
  const live = await liveRevision(tx, postId);
  const history = await tx.blogRevision.findMany({
    where: { postId },
    orderBy: { number: "desc" },
    take: 20,
    select: summarySelect,
  });
  return {
    sourceHash: draft.sourceHash,
    blockers: draft.blockers,
    working: working
      ? { ...summary(working), snapshot: blogPublicationSnapshotSchema.parse(working.snapshot) }
      : null,
    live: live ? summary(live) : null,
    history: history.map(summary),
  };
}
async function retire(tx: Prisma.TransactionClient, live: SummaryRow, actorId: string, now: Date) {
  await tx.blogRevision.update({
    where: { id: live.id },
    data: { retiredAt: now, retiredById: actorId, version: { increment: 1 } },
  });
}
async function apply(
  tx: Prisma.TransactionClient,
  postId: string,
  actorId: string,
  command: BlogPublicationCommand,
) {
  const live = await liveRevision(tx, postId);
  if (command.action === "unpublish") {
    if (
      !live ||
      live.id !== command.revisionId.toLowerCase() ||
      live.version !== command.expectedVersion
    )
      throw conflict("Live revision changed; reload before unpublishing");
    await tx.blogPublishedLocale.deleteMany({ where: { postId } });
    await retire(tx, live, actorId, new Date());
    return;
  }
  const working = await tx.blogRevision.findUnique({
    where: { postId_workingSlot: { postId, workingSlot: 0 } },
  });
  if (command.action === "submit") {
    if (working) throw conflict("A review revision already exists");
    const draft = await readSource(tx, postId);
    if (draft.sourceHash !== command.expectedSourceHash)
      throw conflict("Editorial source changed; reload before submitting", "BLOG_SOURCE_CHANGED");
    if (!draft.snapshot)
      throw conflict("Blog content is not ready for publication", "BLOG_PUBLICATION_NOT_READY");
    const snapshot = draft.snapshot;
    const revisionId = randomUUID();
    const ids = [
      ...new Set(
        [snapshot.coverMediaId, snapshot.author.photoMediaId].filter(
          (id): id is string => id !== null,
        ),
      ),
    ].sort();
    for (const id of ids) {
      await tx.$queryRaw`SELECT id FROM media_assets WHERE id = ${id}::uuid FOR UPDATE`;
      const asset = await tx.mediaAsset.findUnique({
        where: { id },
        select: { kind: true, status: true },
      });
      if (!asset || asset.kind !== "IMAGE" || asset.status !== "READY")
        throw conflict("Publication image is unavailable", "MEDIA_STATE_CONFLICT");
      await attachMediaReference(tx, id, blogRevisionMediaKey(postId, revisionId));
    }
    const previous = await tx.blogRevision.aggregate({ where: { postId }, _max: { number: true } });
    await tx.blogRevision.create({
      data: {
        id: revisionId,
        postId,
        number: (previous._max.number ?? 0) + 1,
        state: "IN_REVIEW",
        workingSlot: 0,
        sourceHash: draft.sourceHash,
        snapshot: snapshot as unknown as Prisma.InputJsonValue,
        createdById: actorId,
      },
    });
    return;
  }
  if (
    !working ||
    working.id !== command.revisionId.toLowerCase() ||
    working.version !== command.expectedVersion
  )
    throw conflict("Review revision changed; reload before continuing");
  if (command.action === "withdraw") {
    await tx.blogRevision.update({
      where: { id: working.id },
      data: {
        state: "WITHDRAWN",
        workingSlot: working.number,
        withdrawnById: actorId,
        version: { increment: 1 },
      },
    });
    return;
  }
  const draft = await readSource(tx, postId);
  if (draft.sourceHash !== working.sourceHash || !draft.snapshot)
    throw conflict(
      "Editorial source changed; withdraw and submit a new review",
      "BLOG_SOURCE_CHANGED",
    );
  const frozen = blogPublicationSnapshotSchema.parse(working.snapshot);
  if (hashBlogSource(frozen) !== working.sourceHash)
    throw new Error("Blog revision snapshot hash mismatch");
  if (command.action === "approve") {
    if (working.state !== "IN_REVIEW") throw conflict("Only a review revision can be approved");
    await tx.blogRevision.update({
      where: { id: working.id },
      data: { state: "APPROVED", approvedById: actorId, version: { increment: 1 } },
    });
    return;
  }
  if (working.state !== "APPROVED") throw conflict("Only an approved revision can be published");
  const now = new Date();
  if (live) await retire(tx, live, actorId, now);
  await tx.blogPublishedLocale.deleteMany({ where: { postId } });
  await tx.blogRevision.update({
    where: { id: working.id },
    data: {
      state: "PUBLISHED",
      workingSlot: working.number,
      publishedAt: now,
      publishedById: actorId,
      version: { increment: 1 },
    },
  });
  await tx.blogPublishedLocale.createMany({
    data: (["en", "tr"] as const).map((locale) => ({
      postId,
      locale,
      revisionId: working.id,
      slug: frozen[locale].slug,
      publishedAt: now,
    })),
  });
}
export class BlogPublicationService {
  constructor(private readonly db: PrismaClient) {}
  async get(postId: string) {
    return this.db.$transaction((tx) => status(tx, postId.toLowerCase()), {
      isolationLevel: "RepeatableRead",
      timeout: 15000,
    });
  }
  async command(postId: string, actorId: string, input: unknown) {
    const id = postId.toLowerCase();
    const command = blogPublicationCommandSchema.parse(input);
    try {
      return await this.db.$transaction(
        async (tx) => {
          const locked = await tx.$queryRaw<
            { id: string }[]
          >`SELECT id FROM blog_posts WHERE id = ${id}::uuid FOR UPDATE`;
          if (!locked.length) throw missing();
          // Update the locked parent even for workflow-only mutations: concurrent RR commands
          // cannot continue on a stale transaction snapshot after waiting for this row.
          await tx.blogPost.update({ where: { id }, data: { updatedAt: new Date() } });
          await apply(tx, id, actorId, command);
          return status(tx, id);
        },
        { isolationLevel: "RepeatableRead", timeout: 15000 },
      );
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError) {
        const adapterError = error.meta?.driverAdapterError as
          | {
              cause?: {
                originalCode?: string;
                kind?: string;
              };
            }
          | undefined;

        const isTransactionConflict =
          error.code === "P2034" ||
          (error.code === "P2010" &&
            (["40001", "40P01"].includes(String(error.meta?.code)) ||
              ["40001", "40P01"].includes(String(adapterError?.cause?.originalCode)) ||
              adapterError?.cause?.kind === "TransactionWriteConflict"));

        if (error.code === "P2002" || isTransactionConflict) {
          throw conflict("Concurrent publication or public slug conflict; reload before retrying");
        }
      }

      throw error;
    }
  }
}
