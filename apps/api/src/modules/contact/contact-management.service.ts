import {
  contactManagementListQuerySchema,
  contactManagementPageQuerySchema,
  contactStatusCommandSchema,
  createContactNoteSchema,
} from "@corporate-web/contracts";
import type { ContactManagementRepository } from "./contact-management.repository.js";

type Repository = Pick<
  ContactManagementRepository,
  "list" | "detail" | "changeStatus" | "notes" | "addNote" | "events"
>;
export class ContactManagementService {
  constructor(private readonly repository: Repository) {}
  list(query: unknown) {
    return this.repository.list(contactManagementListQuerySchema.parse(query));
  }
  detail(id: string) {
    return this.repository.detail(id);
  }
  changeStatus(id: string, actorId: string, input: unknown) {
    return this.repository.changeStatus(id, actorId, contactStatusCommandSchema.parse(input));
  }
  notes(id: string, query: unknown) {
    return this.repository.notes(id, contactManagementPageQuerySchema.parse(query));
  }
  addNote(id: string, actorId: string, input: unknown) {
    return this.repository.addNote(id, actorId, createContactNoteSchema.parse(input).body);
  }
  events(id: string, query: unknown) {
    return this.repository.events(id, contactManagementPageQuerySchema.parse(query));
  }
}
