import type { CreateContactSubmissionInput } from "@corporate-web/contracts";
import { createEmailOutbox } from "../email/email-outbox.js";
import { readEmailOutboxPolicy } from "../email/email-outbox-policy.js";
import type { PrismaClient } from "../../generated/prisma/client.js";

export interface ContactSubmissionWriter {
  create(input: CreateContactSubmissionInput, acknowledgedAt: Date): Promise<void>;
}

export class ContactSubmissionRepository implements ContactSubmissionWriter {
  constructor(private readonly db: PrismaClient) {}

  async create(input: CreateContactSubmissionInput, acknowledgedAt: Date): Promise<void> {
    const policy = readEmailOutboxPolicy(process.env);
    await this.db.$transaction(async (tx) => {
      const row = await tx.contactSubmission.create({
        data: {
          fullName: input.fullName,
          email: input.email,
          phone: input.phone,
          subject: input.subject,
          message: input.message,
          locale: input.locale,
          privacyNoticeVersion: input.privacyNoticeVersion,
          privacyAcknowledgedAt: acknowledgedAt,
          status: "NEW",
          version: 0,
        },
        select: { id: true },
      });
      await createEmailOutbox(tx, { contactId: row.id }, input.locale, policy);
    });
  }
}
