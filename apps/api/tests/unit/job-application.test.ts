import { describe, expect, it } from "vitest";
import {
  CAREER_CV_MAX_BYTES,
  publicJobApplicationSchema,
  jobApplicationStatusCommandSchema,
  jobApplicationListQuerySchema,
  jobApplicationAcceptedSchema,
} from "@corporate-web/contracts";
import {
  decodeCareerCv,
  cvStorageKey,
  cvChecksum,
  assertPdfEnvelope,
} from "../../src/modules/career/career-cv.js";
import { assertJobApplicationTransition } from "../../src/modules/career/job-application-policy.js";
import { hasPermission } from "../../src/constants/permissions.js";
const id = "12345678-1234-4234-8234-123456789abc";
const pdf = Buffer.from("%PDF-1.7\nsynthetic envelope\n%%EOF\n");
const input = {
  jobId: id,
  fullName: "Synthetic applicant",
  email: "applicant@example.invalid",
  locale: "en",
  privacyNoticeVersion: "career-v1",
  privacyNoticeAcknowledged: true,
  cvBase64: pdf.toString("base64"),
};
describe("Job application", () => {
  it("accepts strict applicant input and rejects injected metadata", () => {
    expect(publicJobApplicationSchema.parse(input).phone).toBeNull();
    for (const extra of [
      { status: "CLEAN" },
      { storageKey: "other" },
      { website: "spam" },
      { privacyNoticeAcknowledged: false },
    ])
      expect(publicJobApplicationSchema.safeParse({ ...input, ...extra }).success).toBe(false);
  });
  it("accepts canonical base64 and rejects alternate encodings", () => {
    expect(decodeCareerCv(input.cvBase64)).toEqual(pdf);
    for (const value of [
      "",
      "!!!!",
      input.cvBase64 + "\n",
      "data:application/pdf;base64," + input.cvBase64,
    ])
      expect(() => decodeCareerCv(value)).toThrow();
  });
  it("requires a PDF header and EOF but does not certify malware safety", () => {
    for (const value of ["fake PDF", "%PDF-1.7\nno eof", "%PDF-1.7\n%%EOF\ntrailing payload"])
      expect(() => assertPdfEnvelope(Buffer.from(value))).toThrow();
  });
  it("rejects files larger than 5 MiB even within the last base64 group", () => {
    const bytes = Buffer.alloc(CAREER_CV_MAX_BYTES + 1);
    expect(() => decodeCareerCv(bytes.toString("base64"))).toThrow();
  });
  it("uses server-generated UUID paths and checksum", () => {
    expect(cvStorageKey(id)).toBe(`career/cv/${id}.pdf`);
    expect(cvChecksum(pdf)).toMatch(/^[a-f0-9]{64}$/);
    expect(() => cvStorageKey("../cv")).toThrow();
  });
  it("allows only configured status transitions and terminal states", () => {
    expect(() => assertJobApplicationTransition("NEW", "UNDER_REVIEW")).not.toThrow();
    expect(() => assertJobApplicationTransition("NEW", "HIRED")).toThrow();
    expect(() => assertJobApplicationTransition("REJECTED", "NEW")).toThrow();
    expect(
      jobApplicationStatusCommandSchema.safeParse({ status: "NEW", expectedVersion: -1 }).success,
    ).toBe(false);
  });
  it("limits list filters and strips private response fields by strict validation", () => {
    expect(jobApplicationListQuerySchema.parse({ jobId: id }).limit).toBe(20);
    expect(jobApplicationListQuerySchema.safeParse({ email: input.email }).success).toBe(false);
    expect(
      jobApplicationAcceptedSchema.safeParse({ success: true, data: { accepted: true, id } })
        .success,
    ).toBe(false);
  });
  it("restricts application management and download to ADMIN", () => {
    for (const action of ["read", "update-status", "add-note", "download-cv"]) {
      expect(hasPermission("ADMIN", `job-applications:${action}`)).toBe(true);
      expect(hasPermission("EDITOR", `job-applications:${action}`)).toBe(false);
      expect(hasPermission("AUTHOR", `job-applications:${action}`)).toBe(false);
    }
  });
});
