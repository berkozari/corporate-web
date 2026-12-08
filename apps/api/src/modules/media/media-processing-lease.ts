import { randomUUID } from "node:crypto";
import type { Prisma } from "../../generated/prisma/client.js";
import { prisma } from "../../lib/prisma.js";
import { LEASE_MS, MAX_PROCESSING_ATTEMPTS, retryDelayMs } from "./media-job.js";

function due(now: Date): Prisma.MediaAssetWhereInput {
  return {
    OR: [
      { status: "UPLOADED", processingAvailableAt: { lte: now }, processingToken: null },
      { status: "PROCESSING", processingLeaseUntil: { lte: now } },
      // Legacy manual processing claims have no token. Give them a grace period.
      {
        status: "PROCESSING",
        processingToken: null,
        processingLeaseUntil: null,
        updatedAt: { lte: new Date(now.getTime() - LEASE_MS) },
      },
    ],
  };
}
export function dispatchWhere(now: Date): Prisma.MediaAssetWhereInput {
  return {
    kind: "IMAGE",
    mimeType: { not: null },
    sizeBytes: { not: null },
    checksumSha256: { not: null },
    processingAttempts: { lt: MAX_PROCESSING_ATTEMPTS },
    ...due(now),
  };
}
export async function claimProcessing(id: string, generation: number, now = new Date()) {
  const token = randomUUID();
  const result = await prisma.mediaAsset.updateMany({
    where: {
      ...dispatchWhere(now),
      id,
      processingAttempts: generation < MAX_PROCESSING_ATTEMPTS ? generation : -1,
    },
    data: {
      status: "PROCESSING",
      processingToken: token,
      processingLeaseUntil: new Date(now.getTime() + LEASE_MS),
      processingAttempts: { increment: 1 },
    },
  });
  return result.count === 1 ? { token, attempt: generation + 1 } : null;
}
export async function releaseProcessing(
  id: string,
  token: string,
  attempt: number,
  retry: boolean,
  now = new Date(),
): Promise<"retry-scheduled" | "failed" | "skipped"> {
  const again = retry && attempt < MAX_PROCESSING_ATTEMPTS;
  const result = await prisma.mediaAsset.updateMany({
    where: {
      id,
      status: "PROCESSING",
      processingToken: token,
      processingAttempts: attempt,
      processingLeaseUntil: { gt: now },
    },
    data: {
      status: again ? "UPLOADED" : "FAILED",
      processingToken: null,
      processingLeaseUntil: null,
      processingAvailableAt: again ? new Date(now.getTime() + retryDelayMs(attempt)) : now,
    },
  });
  return result.count !== 1 ? "skipped" : again ? "retry-scheduled" : "failed";
}
export async function expireExhausted(now = new Date(), ids?: string[]): Promise<number> {
  const result = await prisma.mediaAsset.updateMany({
    where: {
      kind: "IMAGE",
      ...(ids ? { id: { in: ids } } : {}),
      processingAttempts: { gte: MAX_PROCESSING_ATTEMPTS },
      ...due(now),
    },
    data: { status: "FAILED", processingToken: null, processingLeaseUntil: null },
  });
  return result.count;
}
