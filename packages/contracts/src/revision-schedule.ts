import { z } from "zod";
import { revisionPublishSchema } from "./revision-content.js";

export const revisionScheduleSchema = revisionPublishSchema.extend({
  scheduledAt: z.iso.datetime({ offset: true }),
});
export const publicationJobSchema = revisionPublishSchema.extend({
  pageId: z.uuid().refine((id) => id === id.toLowerCase()),
});
export type PublicationJob = z.infer<typeof publicationJobSchema>;
