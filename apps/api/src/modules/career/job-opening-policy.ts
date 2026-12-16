import { isCompleteJobContent, type JobOpeningStatus } from "@corporate-web/contracts";
import { AppError } from "../../utils/app-error.js";
const transitions: Record<JobOpeningStatus, readonly JobOpeningStatus[]> = {
  DRAFT: ["PUBLISHED", "ARCHIVED"],
  PUBLISHED: ["CLOSED"],
  CLOSED: ["DRAFT", "ARCHIVED"],
  ARCHIVED: [],
};
export function assertJobOpeningTransition(from: JobOpeningStatus, to: JobOpeningStatus): void {
  if (!transitions[from].includes(to))
    throw new AppError("Invalid job status transition", 409, "JOB_STATUS_TRANSITION_CONFLICT");
}
export function isJobOpeningReady(
  en: unknown,
  tr: unknown,
  deadline: Date | null,
  now: Date,
): boolean {
  return (
    isCompleteJobContent(en) &&
    isCompleteJobContent(tr) &&
    (deadline === null || deadline.getTime() > now.getTime())
  );
}
