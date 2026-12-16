import type { ContactStatus } from "@corporate-web/contracts";
import { AppError } from "../../utils/app-error.js";

const transitions: Readonly<Record<ContactStatus, readonly ContactStatus[]>> = {
  NEW: ["IN_PROGRESS", "SPAM"],
  IN_PROGRESS: ["RESOLVED", "SPAM"],
  RESOLVED: ["IN_PROGRESS", "ARCHIVED"],
  SPAM: ["NEW", "ARCHIVED"],
  ARCHIVED: ["IN_PROGRESS"],
};
export function assertContactTransition(from: ContactStatus, to: ContactStatus): void {
  if (!transitions[from].includes(to)) {
    throw new AppError(
      "Contact status transition is not allowed",
      409,
      "CONTACT_STATUS_TRANSITION_CONFLICT",
    );
  }
}
