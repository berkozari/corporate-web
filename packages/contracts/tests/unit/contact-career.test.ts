import { describe, expect, it } from "vitest";
import * as domain from "../../src/contact-career.js";

const identity = {
  fullName: " Test Aday ",
  email: "test@example.invalid",
  locale: "tr",
  privacyNoticeVersion: "contact-v1",
  privacyNoticeAcknowledged: true,
};
const contact = { ...identity, subject: "Bilgi", message: "Merhaba\nBilgi almak istiyorum." };
const job = {
  title: "Engineer",
  slug: "engineer",
  department: "Engineering",
  location: "Istanbul",
  employmentType: "FULL_TIME",
  workplaceType: "HYBRID",
};
const application = { ...identity, jobId: "9c570e66-8a7e-4b5b-8f71-6ab55d342121" };
const cv = { mimeType: "application/pdf", sizeBytes: 1024, checksumSha256: "a".repeat(64) };

describe("contact and career foundation", () => {
  it("normalizes contact identity without changing multiline text", () => {
    expect(domain.createContactSubmissionSchema.parse(contact)).toMatchObject({
      fullName: "Test Aday",
      phone: null,
      message: contact.message,
    });
  });
  it("rejects missing acknowledgment, false and invalid notice versions", () => {
    for (const value of [false, undefined, null])
      expect(
        domain.createContactSubmissionSchema.safeParse({
          ...contact,
          privacyNoticeAcknowledged: value,
        }).success,
      ).toBe(false);
    expect(
      domain.createContactSubmissionSchema.safeParse({
        ...contact,
        privacyNoticeVersion: "bad version",
      }).success,
    ).toBe(false);
  });
  it("validates identity, email, phone and locale", () => {
    for (const fields of [
      { fullName: " " },
      { email: "invalid" },
      { phone: "abc" },
      { phone: "123" },
      { locale: "de" },
    ])
      expect(
        domain.createContactSubmissionSchema.safeParse({ ...contact, ...fields }).success,
      ).toBe(false);
    expect(
      domain.createContactSubmissionSchema.safeParse({ ...contact, phone: "+90 555 123 45 67" })
        .success,
    ).toBe(true);
  });
  it("bounds and validates contact text", () => {
    for (const fields of [
      { message: " " },
      { message: "x".repeat(5001) },
      { message: "a\0b" },
      { subject: "a\nb" },
      { subject: "x".repeat(201) },
      { message: "\ud800" },
    ])
      expect(
        domain.createContactSubmissionSchema.safeParse({ ...contact, ...fields }).success,
      ).toBe(false);
  });
  it("rejects server-controlled fields and unknown keys", () => {
    for (const fields of [
      { status: "RESOLVED" },
      { version: 1 },
      { privacyAcknowledgedAt: "2026-12-16" },
      { ipAddress: "127.0.0.1" },
      { notes: [] },
    ])
      expect(
        domain.createContactSubmissionSchema.safeParse({ ...contact, ...fields }).success,
      ).toBe(false);
  });
  it("creates a job draft payload without publication state", () => {
    expect(domain.createJobOpeningSchema.parse(job)).toMatchObject({
      summary: "",
      description: "",
      applicationDeadline: null,
    });
    expect(domain.createJobOpeningSchema.safeParse({ ...job, status: "PUBLISHED" }).success).toBe(
      false,
    );
  });
  it("validates job slug, type, workplace, text and deadline", () => {
    for (const fields of [
      { slug: "Bad/slug" },
      { employmentType: "OTHER" },
      { workplaceType: "OTHER" },
      { department: " " },
      { description: "x".repeat(20001) },
      { applicationDeadline: "2026-12-16" },
    ])
      expect(domain.createJobOpeningSchema.safeParse({ ...job, ...fields }).success).toBe(false);
    expect(
      domain.createJobOpeningSchema.safeParse({
        ...job,
        applicationDeadline: "2027-01-01T12:00:00+03:00",
      }).success,
    ).toBe(true);
  });
  it("allows only TR translation with localized fields", () => {
    const translation = {
      title: "Mühendis",
      slug: "muhendis",
      department: "Mühendislik",
      location: "İstanbul",
      locale: "tr",
    };
    expect(domain.jobOpeningTranslationInputSchema.safeParse(translation).success).toBe(true);
    expect(
      domain.jobOpeningTranslationInputSchema.safeParse({ ...translation, locale: "en" }).success,
    ).toBe(false);
    expect(
      domain.jobOpeningTranslationInputSchema.safeParse({
        ...translation,
        employmentType: "FULL_TIME",
      }).success,
    ).toBe(false);
  });
  it("validates application identity and job ID without CV storage fields", () => {
    expect(domain.createJobApplicationSchema.parse(application).coverLetter).toBe("");
    for (const fields of [
      { jobId: "bad" },
      { storageKey: "career/cv/example.pdf" },
      { status: "HIRED" },
      { coverLetter: "x".repeat(5001) },
    ])
      expect(
        domain.createJobApplicationSchema.safeParse({ ...application, ...fields }).success,
      ).toBe(false);
  });
  it("restricts CV metadata to PDF, integer size and SHA-256", () => {
    expect(
      domain.careerCvMetadataSchema.safeParse({ ...cv, sizeBytes: domain.CAREER_CV_MAX_BYTES })
        .success,
    ).toBe(true);
    for (const fields of [
      { sizeBytes: 0 },
      { sizeBytes: 5242881 },
      { sizeBytes: 1.5 },
      { mimeType: "image/png" },
      { checksumSha256: "ABC" },
      { status: "CLEAN" },
    ])
      expect(domain.careerCvMetadataSchema.safeParse({ ...cv, ...fields }).success).toBe(false);
  });
  it("validates bounded internal notes without trusting an actor ID", () => {
    expect(
      domain.internalContactCareerNoteSchema.safeParse({ body: "Review\nnext step" }).success,
    ).toBe(true);
    for (const body of [" ", "x".repeat(2001), "a\0b"])
      expect(domain.internalContactCareerNoteSchema.safeParse({ body }).success).toBe(false);
    expect(
      domain.internalContactCareerNoteSchema.safeParse({
        body: "Note",
        authorId: application.jobId,
      }).success,
    ).toBe(false);
  });
  it("recognizes lifecycle states but rejects unsupported values", () => {
    expect(domain.contactSubmissionStatusSchema.safeParse("SPAM").success).toBe(true);
    expect(domain.jobOpeningStatusSchema.safeParse("PUBLISHED").success).toBe(true);
    expect(domain.jobApplicationStatusSchema.safeParse("WITHDRAWN").success).toBe(true);
    expect(domain.jobApplicationDocumentStatusSchema.safeParse("QUARANTINED").success).toBe(true);
    expect(domain.jobApplicationDocumentStatusSchema.safeParse("READY").success).toBe(false);
  });
});
