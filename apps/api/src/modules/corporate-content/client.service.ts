import {
  createClientSchema,
  clientIdParamsSchema,
  clientListQuerySchema,
  clientMediaSchema,
  clientTranslationInputSchema,
  updateClientSchema,
} from "@corporate-web/contracts";
import { Prisma } from "../../generated/prisma/client.js";
import { AppError } from "../../utils/app-error.js";
import { createPaginationMeta } from "../../utils/pagination.js";
import type { ClientRepository } from "./client.repository.js";

const canonical = (id: string) => clientIdParamsSchema.parse({ id }).id.toLowerCase();
function serialize<T extends { createdAt: Date; updatedAt: Date }>(row: T) {
  return { ...row, createdAt: row.createdAt.toISOString(), updatedAt: row.updatedAt.toISOString() };
}
async function relationWrite<T>(action: () => Promise<T>): Promise<T> {
  try {
    return await action();
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2003")
      throw new AppError(
        "Client is referenced by a project or testimonial",
        409,
        "CLIENT_RELATION_CONFLICT",
      );
    throw error;
  }
}
export class ClientManagementService {
  constructor(private readonly repo: ClientRepository) {}
  async list(input: unknown) {
    const query = clientListQuerySchema.parse(input);
    const { total, items } = await this.repo.list(query);
    return { items: items.map(serialize), pagination: createPaginationMeta(query, total) };
  }
  async detail(id: string) {
    return serialize(await this.repo.detail(canonical(id)));
  }
  async create(input: unknown) {
    return serialize(await this.repo.create(createClientSchema.parse(input)));
  }
  async update(id: string, input: unknown) {
    return serialize(await this.repo.update(canonical(id), updateClientSchema.parse(input)));
  }
  remove(id: string) {
    return relationWrite(() => this.repo.remove(canonical(id)));
  }
  async translations(id: string) {
    return (await this.repo.translations(canonical(id))).map(serialize);
  }
  async translation(id: string) {
    return serialize(await this.repo.translation(canonical(id)));
  }
  async putTranslation(id: string, input: unknown) {
    return serialize(
      await this.repo.putTranslation(canonical(id), clientTranslationInputSchema.parse(input)),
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
      clientMediaSchema.parse(input).logoMediaId?.toLowerCase() ?? null,
    );
  }
}
