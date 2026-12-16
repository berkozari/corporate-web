import type {
  ContactStatus,
  JobApplicationStatus,
  JobOpeningStatus,
} from "@corporate-web/contracts";
export const contactTransitions: Record<ContactStatus, readonly ContactStatus[]> = {
  NEW: ["IN_PROGRESS", "SPAM"],
  IN_PROGRESS: ["RESOLVED", "SPAM"],
  RESOLVED: ["IN_PROGRESS", "ARCHIVED"],
  SPAM: ["NEW", "ARCHIVED"],
  ARCHIVED: ["IN_PROGRESS"],
};
export const applicationTransitions: Record<JobApplicationStatus, readonly JobApplicationStatus[]> =
  {
    NEW: ["UNDER_REVIEW", "REJECTED", "WITHDRAWN"],
    UNDER_REVIEW: ["SHORTLISTED", "REJECTED", "WITHDRAWN"],
    SHORTLISTED: ["INTERVIEW", "UNDER_REVIEW", "REJECTED", "WITHDRAWN"],
    INTERVIEW: ["HIRED", "REJECTED", "WITHDRAWN"],
    HIRED: [],
    REJECTED: [],
    WITHDRAWN: [],
  };
export const jobTransitions: Record<JobOpeningStatus, readonly JobOpeningStatus[]> = {
  DRAFT: ["PUBLISHED", "ARCHIVED"],
  PUBLISHED: ["CLOSED"],
  CLOSED: ["DRAFT", "ARCHIVED"],
  ARCHIVED: [],
};
