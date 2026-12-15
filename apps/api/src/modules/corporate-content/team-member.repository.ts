import type {
  CreateTeamMemberInput,
  TeamMemberListQuery,
  TeamMemberTranslationInput,
  UpdateTeamMemberInput,
} from "@corporate-web/contracts";
import type { Prisma, PrismaClient } from "../../generated/prisma/client.js";
import { AppError } from "../../utils/app-error.js";
import { attachMediaReference, detachMediaReference } from "../media/media-deletion.js";

const summarySelect = {
  id: true,
  name: true,
  role: true,
  position: true,
  isVisible: true,
  isFeatured: true,
  createdAt: true,
  updatedAt: true,
} satisfies Prisma.TeamMemberSelect;
export function teamMemberListWhere(query: TeamMemberListQuery): Prisma.TeamMemberWhereInput {
  const search = query.search?.replace(/[\\%_]/g, (value) => `\\${value}`);
  return {
    ...(query.isVisible === undefined ? {} : { isVisible: query.isVisible }),
    ...(query.isFeatured === undefined ? {} : { isFeatured: query.isFeatured }),
    ...(search
      ? {
          OR: [
            { name: { contains: search, mode: "insensitive" as const } },
            { role: { contains: search, mode: "insensitive" as const } },
            {
              translations: {
                some: { locale: "tr", role: { contains: search, mode: "insensitive" as const } },
              },
            },
          ],
        }
      : {}),
  };
}
function missing() {
  return new AppError("Team member not found", 404, "NOT_FOUND");
}
export function teamMemberMediaKey(id: string) {
  return `corporate:team-member:${id.toLowerCase()}:photo`;
}
async function currentPhoto(tx: Prisma.TransactionClient, id: string) {
  const rows = await tx.mediaReference.findMany({
    where: { ownerKey: teamMemberMediaKey(id) },
    select: { mediaAssetId: true },
    take: 2,
  });
  if (rows.length > 1) throw new Error("Duplicate team member photo references");
  return rows[0]?.mediaAssetId ?? null;
}
async function replacePhoto(tx: Prisma.TransactionClient, id: string, next: string | null) {
  const before = await currentPhoto(tx, id);
  for (const mediaId of [
    ...new Set([before, next].filter((value): value is string => value !== null)),
  ].sort()) {
    await tx.$queryRaw`SELECT id FROM media_assets WHERE id = ${mediaId}::uuid FOR UPDATE`;
  }
  if (next !== null) {
    const asset = await tx.mediaAsset.findUnique({
      where: { id: next },
      select: { status: true, kind: true },
    });
    if (!asset) throw new AppError("Media asset not found", 404, "NOT_FOUND");
    if (asset.status !== "READY" || asset.kind !== "IMAGE")
      throw new AppError("Only ready images can be selected", 409, "MEDIA_STATE_CONFLICT");
  }
  if (before !== next) {
    if (before !== null) await detachMediaReference(tx, before, teamMemberMediaKey(id));
    if (next !== null) await attachMediaReference(tx, next, teamMemberMediaKey(id));
  }
  return { photoMediaId: next };
}
export class TeamMemberRepository {
  constructor(private readonly db: PrismaClient) {}
  private async withTeamMember<T>(
    id: string,
    action: (tx: Prisma.TransactionClient) => Promise<T>,
  ): Promise<T> {
    return this.db.$transaction(
      async (tx) => {
        await tx.$queryRaw`SELECT id FROM team_members WHERE id = ${id}::uuid FOR UPDATE`;
        if (!(await tx.teamMember.findUnique({ where: { id }, select: { id: true } })))
          throw missing();
        return action(tx);
      },
      { isolationLevel: "ReadCommitted" },
    );
  }
  create(data: CreateTeamMemberInput) {
    return this.db.teamMember.create({ data });
  }
  async detail(id: string) {
    const row = await this.db.teamMember.findUnique({ where: { id } });
    if (!row) throw missing();
    return row;
  }
  async list(query: TeamMemberListQuery) {
    const where = teamMemberListWhere(query);
    const [total, items] = await this.db.$transaction(
      [
        this.db.teamMember.count({ where }),
        this.db.teamMember.findMany({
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
  update(id: string, data: UpdateTeamMemberInput) {
    return this.withTeamMember(id, (tx) => tx.teamMember.update({ where: { id }, data }));
  }
  async remove(id: string) {
    await this.withTeamMember(id, async (tx) => {
      await replacePhoto(tx, id, null);
      await tx.teamMember.delete({ where: { id } });
    });
  }
  async translations(id: string) {
    // Single relation query with a consistent transaction snapshot.
    return this.withTeamMember(id, (tx) =>
      tx.teamMemberTranslation.findMany({
        where: { teamMemberId: id },
        orderBy: { locale: "asc" },
      }),
    );
  }
  async translation(id: string) {
    return this.withTeamMember(id, async (tx) => {
      const row = await tx.teamMemberTranslation.findUnique({
        where: { teamMemberId_locale: { teamMemberId: id, locale: "tr" } },
      });
      if (!row) throw new AppError("Team member translation not found", 404, "NOT_FOUND");
      return row;
    });
  }
  putTranslation(id: string, data: TeamMemberTranslationInput) {
    return this.withTeamMember(id, async (tx) => {
      const row = await tx.teamMemberTranslation.upsert({
        where: { teamMemberId_locale: { teamMemberId: id, locale: "tr" } },
        create: { teamMemberId: id, ...data },
        update: { role: data.role, bio: data.bio },
      });
      await tx.teamMember.update({ where: { id }, data: { updatedAt: new Date() } });
      return row;
    });
  }
  async removeTranslation(id: string) {
    await this.withTeamMember(id, async (tx) => {
      const result = await tx.teamMemberTranslation.deleteMany({
        where: { teamMemberId: id, locale: "tr" },
      });
      if (!result.count) throw new AppError("Team member translation not found", 404, "NOT_FOUND");
      await tx.teamMember.update({ where: { id }, data: { updatedAt: new Date() } });
    });
  }
  media(id: string) {
    return this.withTeamMember(id, async (tx) => ({ photoMediaId: await currentPhoto(tx, id) }));
  }
  setMedia(id: string, mediaId: string | null) {
    return this.withTeamMember(id, async (tx) => {
      const result = await replacePhoto(tx, id, mediaId);
      await tx.teamMember.update({ where: { id }, data: { updatedAt: new Date() } });
      return result;
    });
  }
}
