import { blogIdParamsSchema, replaceBlogPostRelationshipsSchema } from "@corporate-web/contracts";
import type { BlogRelationshipsRepository } from "./blog-relationships.repository.js";
const canonical = (id: string) => blogIdParamsSchema.parse({ id }).id.toLowerCase();
export class BlogRelationshipsService {
  constructor(private readonly repo: BlogRelationshipsRepository) {}
  get(id: string) {
    return this.repo.get(canonical(id));
  }
  replace(id: string, input: unknown) {
    return this.repo.replace(canonical(id), replaceBlogPostRelationshipsSchema.parse(input));
  }
}
