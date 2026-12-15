import {
  createFaqSchema,
  faqIdParamsSchema,
  faqListQuerySchema,
  faqTranslationInputSchema,
  updateFaqSchema,
} from "@corporate-web/contracts";
import { createPaginationMeta } from "../../utils/pagination.js";
import type { FaqRepository } from "./faq.repository.js";

const canonical = (id: string) => faqIdParamsSchema.parse({ id }).id.toLowerCase();
function serialize<T extends { createdAt: Date; updatedAt: Date }>(row: T) {
  return { ...row, createdAt: row.createdAt.toISOString(), updatedAt: row.updatedAt.toISOString() };
}
export class FaqManagementService {
  constructor(private readonly repo: FaqRepository) {}
  async list(input: unknown) {
    const query = faqListQuerySchema.parse(input);
    const { total, items } = await this.repo.list(query);
    return { items: items.map(serialize), pagination: createPaginationMeta(query, total) };
  }
  async detail(id: string) {
    return serialize(await this.repo.detail(canonical(id)));
  }
  async create(input: unknown) {
    return serialize(await this.repo.create(createFaqSchema.parse(input)));
  }
  async update(id: string, input: unknown) {
    return serialize(await this.repo.update(canonical(id), updateFaqSchema.parse(input)));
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
      await this.repo.putTranslation(canonical(id), faqTranslationInputSchema.parse(input)),
    );
  }
  removeTranslation(id: string) {
    return this.repo.removeTranslation(canonical(id));
  }
}
