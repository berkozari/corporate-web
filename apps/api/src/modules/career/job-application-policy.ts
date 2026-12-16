import type { JobApplicationStatus } from "@corporate-web/contracts";
import { AppError } from "../../utils/app-error.js";
const transitions: Record<JobApplicationStatus, readonly JobApplicationStatus[]> = {
  NEW: ["UNDER_REVIEW", "REJECTED", "WITHDRAWN"],
  UNDER_REVIEW: ["SHORTLISTED", "REJECTED", "WITHDRAWN"],
  SHORTLISTED: ["INTERVIEW", "UNDER_REVIEW", "REJECTED", "WITHDRAWN"],
  INTERVIEW: ["HIRED", "REJECTED", "WITHDRAWN"],
  HIRED: [],
  REJECTED: [],
  WITHDRAWN: [],
};
export function assertJobApplicationTransition(
  from: JobApplicationStatus,
  to: JobApplicationStatus,
): void {
  if (!transitions[from].includes(to))
    throw new AppError(
      "Invalid application status transition",
      409,
      "APPLICATION_STATUS_TRANSITION_CONFLICT",
    );
}
