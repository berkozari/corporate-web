import { mediaDeleteResponseSchema } from "@corporate-web/contracts";
import {
  mediaListResponseSchema,
  mediaListQuerySchema,
  mediaDetailResponseSchema,
  mediaMetadataRequestSchema,
  mediaPreviewResponseSchema,
  mediaCreateUploadRequestSchema,
  mediaCreateUploadResponseSchema,
  mediaCompleteUploadResponseSchema,
  mediaIdParamsSchema,
  type MediaListQuery,
  type MediaVariantKind,
} from "@corporate-web/contracts";
import { authenticatedRequest } from "@/services/api/authenticated-api";
import { queryKeys } from "@/lib/query-keys";
import { authStore } from "@/stores/auth.store";

const endpoint = "/admin/media";
const assetPath = (id: string) => `${endpoint}/${mediaIdParamsSchema.parse({ id }).id}`;
export const mediaKeys = {
  root: (scope: string) => [...queryKeys.session.scope(scope), "media"] as const,
  list: (scope: string, query: MediaListQuery) =>
    [...mediaKeys.root(scope), "list", query] as const,
  detail: (scope: string, id: string) => [...mediaKeys.root(scope), "detail", id] as const,
  preview: (scope: string, id: string, variant: MediaVariantKind) =>
    [...mediaKeys.root(scope), "preview", id, variant] as const,
};
export function listMedia(query: MediaListQuery, signal: AbortSignal) {
  return authenticatedRequest(endpoint, mediaListResponseSchema, {
    params: mediaListQuerySchema.parse(query),
    signal,
  });
}
export function getMedia(id: string, signal: AbortSignal) {
  return authenticatedRequest(assetPath(id), mediaDetailResponseSchema, { signal });
}
export function updateMedia(id: string, input: { title: string | null; altText: string | null }) {
  return authenticatedRequest(assetPath(id), mediaDetailResponseSchema, {
    method: "PATCH",
    data: mediaMetadataRequestSchema.parse(input),
  });
}
export async function getPreview(id: string, variant: MediaVariantKind, signal: AbortSignal) {
  const result = await authenticatedRequest(
    `${assetPath(id)}/preview`,
    mediaPreviewResponseSchema,
    { params: { variant }, signal },
  );
  if (result.data.id !== id || result.data.variant !== variant)
    throw new Error("Invalid preview identity");
  validateStorageUrl(result.data.url);
  return result.data;
}
export function validateStorageUrl(value: string): void {
  const url = new URL(value);
  const local = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname) && url.port === "9004";
  if (
    url.username ||
    url.password ||
    url.hash ||
    !(url.protocol === "https:" || (url.protocol === "http:" && local))
  )
    throw new Error("Invalid storage URL");
}
export function validateFile(file: Pick<File, "name" | "type" | "size">) {
  const data = mediaCreateUploadRequestSchema.parse({
    originalFilename: file.name,
    mimeType: file.type,
    sizeBytes: file.size,
  });
  const extensions = {
    "image/png": /\.png$/i,
    "image/jpeg": /\.jpe?g$/i,
    "image/webp": /\.webp$/i,
  };
  if (
    !extensions[data.mimeType].test(data.originalFilename) ||
    data.originalFilename.trim() !== data.originalFilename ||
    Array.from(data.originalFilename).some((c) => {
      const code = c.charCodeAt(0);
      return (
        code <= 31 ||
        code === 127 ||
        c === "/" ||
        c === "\\" ||
        (code >= 0x202a && code <= 0x202e) ||
        (code >= 0x2066 && code <= 0x2069)
      );
    })
  )
    throw new Error("Invalid filename");
  return data;
}
export function putFile(
  url: string,
  file: File,
  mime: string,
  signal: AbortSignal,
  progress: (percentage: number) => void,
): Promise<void> {
  validateStorageUrl(url);
  return new Promise((resolve, reject) => {
    if (signal.aborted) {
      reject(new Error("Upload cancelled"));
      return;
    }
    const xhr = new XMLHttpRequest();
    const cancel = () => xhr.abort();
    const cleanup = () => signal.removeEventListener("abort", cancel);
    const fail = () => {
      cleanup();
      reject(new Error("Storage upload failed or cancelled"));
    };
    xhr.open("PUT", url);
    xhr.withCredentials = false;
    xhr.timeout = 120_000;
    xhr.setRequestHeader("Content-Type", mime);
    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable && event.total > 0)
        progress(Math.min(100, Math.floor((100 * event.loaded) / event.total)));
    };
    xhr.onload = () => {
      cleanup();
      if (xhr.status >= 200 && xhr.status < 300) {
        progress(100);
        resolve();
      } else fail();
    };
    xhr.onerror = fail;
    xhr.ontimeout = fail;
    xhr.onabort = fail;
    signal.addEventListener("abort", cancel, { once: true });
    try {
      xhr.send(file);
    } catch {
      fail();
    }
  });
}
export async function uploadMedia(
  scope: string,
  file: File,
  signal: AbortSignal,
  progress: (percentage: number) => void,
  phase: (value: string) => void,
) {
  const assertScope = () => {
    if (
      signal.aborted ||
      authStore.getState().session?.scopeId !== scope ||
      authStore.getState().session?.user.role !== "ADMIN"
    )
      throw new Error("Session changed or upload cancelled");
  };
  const data = validateFile(file);
  assertScope();
  phase("Preparing upload");
  const result = await authenticatedRequest(
    `${endpoint}/uploads`,
    mediaCreateUploadResponseSchema,
    { method: "POST", data, signal },
  );
  const signed = result.data;
  assertScope();
  if (
    signed.sizeBytes !== file.size ||
    signed.headers["Content-Type"] !== file.type ||
    Date.parse(signed.expiresAt) <= Date.now()
  )
    throw new Error("Invalid upload grant");
  phase("Uploading");
  await putFile(signed.uploadUrl, file, signed.headers["Content-Type"], signal, progress);
  assertScope();
  phase("Verifying upload");
  const completed = await authenticatedRequest(
    `${endpoint}/uploads/${signed.id}/complete`,
    mediaCompleteUploadResponseSchema,
    { method: "POST", signal },
  );
  assertScope();
  if (
    completed.data.id !== signed.id ||
    completed.data.sizeBytes !== file.size ||
    completed.data.mimeType !== file.type
  )
    throw new Error("Invalid completion result");
  return completed.data;
}
export function shouldPoll(statuses: readonly string[]): boolean {
  return statuses.some((status) => status === "UPLOADED" || status === "PROCESSING");
}

export async function deleteMedia(id: string) {
  const result = await authenticatedRequest(assetPath(id), mediaDeleteResponseSchema, {
    method: "DELETE",
  });
  if (result.data.id !== id) throw new Error("Invalid deletion result");
  return result.data;
}
