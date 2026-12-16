import { createHash } from "node:crypto";
import { CAREER_CV_MAX_BYTES, CAREER_CV_BASE64_MAX } from "@corporate-web/contracts";
import { AppError } from "../../utils/app-error.js";

const invalid = () => new AppError("Invalid PDF document", 400, "CAREER_CV_INVALID");
// Envelope checks only: neither a PDF parser nor a malware scanner.

export function assertPdfEnvelope(bytes: Buffer): void {
  if (bytes.length > CAREER_CV_MAX_BYTES) {
    throw new AppError("CV exceeds allowed size", 413, "PAYLOAD_TOO_LARGE");
  }

  if (!/^%PDF-(?:1\.[0-7]|2\.0)[\r\n]/.test(bytes.subarray(0, 12).toString("latin1"))) {
    throw invalid();
  }

  const tail = bytes.subarray(-1024);
  const eofIndex = tail.lastIndexOf("%%EOF");

  if (eofIndex === -1) {
    throw invalid();
  }

  const allowedWhitespace = [0x09, 0x0a, 0x0c, 0x0d, 0x20];

  for (const byte of tail.subarray(eofIndex + 5)) {
    if (!allowedWhitespace.includes(byte)) {
      throw invalid();
    }
  }
}

export function decodeCareerCv(value: string): Buffer {
  if (value.length > CAREER_CV_BASE64_MAX)
    throw new AppError("CV exceeds allowed size", 413, "PAYLOAD_TOO_LARGE");
  // Avoid a large backtracking regex. Round-trip rejects whitespace, padding errors and noncanonical encodings.
  if (value.length === 0 || value.length % 4 !== 0) throw invalid();
  const bytes = Buffer.from(value, "base64");
  if (bytes.toString("base64") !== value) throw invalid();
  assertPdfEnvelope(bytes);
  return bytes;
}
export const cvChecksum = (bytes: Buffer) => createHash("sha256").update(bytes).digest("hex");
export function cvStorageKey(id: string): string {
  if (
    !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(id) ||
    id.length !== 36
  )
    throw invalid();
  return `career/cv/${id}.pdf`;
}
