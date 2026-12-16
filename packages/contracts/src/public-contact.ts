import { z } from "zod";
import { createContactSubmissionSchema } from "./contact-career.js";

// Optional for older clients; must be empty when supplied. Never persisted.
export const publicContactSubmissionSchema = createContactSubmissionSchema.extend({
  website: z.literal("").optional(),
});

// Intentionally no public record ID, personal data or workflow metadata.
export const contactSubmissionResponseSchema = z.strictObject({
  success: z.literal(true),
  data: z.strictObject({ accepted: z.literal(true) }),
});
export type ContactSubmissionResponse = z.infer<typeof contactSubmissionResponseSchema>;
