import { z } from "zod";
import { AppError } from "../../utils/app-error.js";

export const MAX_UPLOAD_BYTES = 8 * 1024 * 1024;
export const UPLOAD_TTL_SECONDS = 300;

export const uploadMimeSchema = z.enum(["image/jpeg", "image/png", "image/webp"]);

export type UploadMime = z.infer<typeof uploadMimeSchema>;

const extensions: Record<UploadMime, RegExp> = {
  "image/jpeg": /\.jpe?g$/i,
  "image/png": /\.png$/i,
  "image/webp": /\.webp$/i,
};

function isForbiddenFilenameCharacter(character: string): boolean {
  const code = character.charCodeAt(0);

  return (
    character === "/" ||
    character === "\\" ||
    code <= 0x1f ||
    code === 0x7f ||
    (code >= 0x202a && code <= 0x202e) ||
    (code >= 0x2066 && code <= 0x2069)
  );
}

function isValidFilename(name: string): boolean {
  return name === name.trim() && !Array.from(name).some(isForbiddenFilenameCharacter);
}

export const createUploadSchema = z
  .strictObject({
    originalFilename: z.string().min(1).max(255).refine(isValidFilename),
    mimeType: uploadMimeSchema,
    sizeBytes: z.number().int().min(1).max(MAX_UPLOAD_BYTES),
  })
  .refine((value) => extensions[value.mimeType].test(value.originalFilename), {
    path: ["originalFilename"],
    message: "Filename extension must match MIME type",
  });

export type CreateUploadInput = z.infer<typeof createUploadSchema>;

export function invalidUpload(): AppError {
  return new AppError("Uploaded file does not match expected metadata", 422, "INVALID_UPLOAD");
}

export function detectImageMime(bytes: Buffer): UploadMime | null {
  if (
    bytes.length >= 8 &&
    bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))
  ) {
    return "image/png";
  }

  if (bytes.length >= 3 && bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255) {
    return "image/jpeg";
  }

  if (
    bytes.length >= 12 &&
    bytes.toString("ascii", 0, 4) === "RIFF" &&
    bytes.toString("ascii", 8, 12) === "WEBP"
  ) {
    return "image/webp";
  }

  return null;
}

export function verifyUploadBytes(bytes: Buffer, size: number, mime: string): void {
  if (
    size < 1 ||
    size > MAX_UPLOAD_BYTES ||
    bytes.length !== size ||
    detectImageMime(bytes) !== mime
  ) {
    throw invalidUpload();
  }
}
