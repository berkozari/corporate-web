import {
  publicContactSubmissionSchema,
  type CreateContactSubmissionInput,
} from "@corporate-web/contracts";
import { AppError } from "../../utils/app-error.js";
import type { ContactSubmissionWriter } from "./contact-submission.repository.js";

export class ContactSubmissionService {
  constructor(
    private readonly repository: ContactSubmissionWriter,
    private readonly noticeVersion: string | undefined,
  ) {}

  async submit(
    body: unknown,
    beforeWrite: (input: CreateContactSubmissionInput) => Promise<void>,
  ): Promise<{ accepted: true }> {
    if (!this.noticeVersion) {
      throw new AppError("Contact submissions are disabled", 503, "CONTACT_UNAVAILABLE");
    }
    const parsed = publicContactSubmissionSchema.parse(body);
    const input: CreateContactSubmissionInput = {
      fullName: parsed.fullName,
      email: parsed.email,
      phone: parsed.phone,
      subject: parsed.subject,
      message: parsed.message,
      locale: parsed.locale,
      privacyNoticeVersion: parsed.privacyNoticeVersion,
      privacyNoticeAcknowledged: parsed.privacyNoticeAcknowledged,
    };
    if (input.privacyNoticeVersion !== this.noticeVersion) {
      throw new AppError(
        "Reload the current privacy notice before submitting",
        409,
        "CONTACT_NOTICE_VERSION_CONFLICT",
      );
    }
    // Reserve only validated submissions. Never release after an uncertain DB write.
    await beforeWrite(input);
    await this.repository.create(input, new Date());
    return { accepted: true };
  }
}
