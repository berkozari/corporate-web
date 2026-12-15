import {
  createTeamMemberSchema,
  teamMemberIdParamsSchema,
  teamMemberListQuerySchema,
  teamMemberMediaSchema,
  teamMemberTranslationInputSchema,
  updateTeamMemberSchema,
} from "@corporate-web/contracts";
import { createPaginationMeta } from "../../utils/pagination.js";
import type { TeamMemberRepository } from "./team-member.repository.js";

const canonical = (id: string) => teamMemberIdParamsSchema.parse({ id }).id.toLowerCase();
function serialize<T extends { createdAt: Date; updatedAt: Date }>(row: T) {
  return { ...row, createdAt: row.createdAt.toISOString(), updatedAt: row.updatedAt.toISOString() };
}
export class TeamMemberManagementService {
  constructor(private readonly repo: TeamMemberRepository) {}
  async list(input: unknown) {
    const query = teamMemberListQuerySchema.parse(input);
    const { total, items } = await this.repo.list(query);
    return { items: items.map(serialize), pagination: createPaginationMeta(query, total) };
  }
  async detail(id: string) {
    return serialize(await this.repo.detail(canonical(id)));
  }
  async create(input: unknown) {
    return serialize(await this.repo.create(createTeamMemberSchema.parse(input)));
  }
  async update(id: string, input: unknown) {
    return serialize(await this.repo.update(canonical(id), updateTeamMemberSchema.parse(input)));
  }
  remove(id: string) {
    return this.repo.remove(canonical(id));
  }
  async translations(id: string) {
    return (await this.repo.translations(canonical(id))).map(serialize);
  }
  async translation(id: string) {
    return serialize(await this.repo.translation(canonical(id)));
  }
  async putTranslation(id: string, input: unknown) {
    return serialize(
      await this.repo.putTranslation(canonical(id), teamMemberTranslationInputSchema.parse(input)),
    );
  }
  removeTranslation(id: string) {
    return this.repo.removeTranslation(canonical(id));
  }
  media(id: string) {
    return this.repo.media(canonical(id));
  }
  setMedia(id: string, input: unknown) {
    return this.repo.setMedia(
      canonical(id),
      teamMemberMediaSchema.parse(input).photoMediaId?.toLowerCase() ?? null,
    );
  }
}
