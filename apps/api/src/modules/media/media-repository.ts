import { prisma } from "../../lib/prisma.js";
import { mediaMetadataSchema, imageDimensionsSchema } from "./media-metadata.js";

export class MediaRepository {
  constructor(private readonly db: Pick<typeof prisma, "mediaAsset"> = prisma) {}

  async updateMetadata(id: string, input: unknown): Promise<boolean> {
    const data = mediaMetadataSchema.parse(input);
    const result = await this.db.mediaAsset.updateMany({
      where: { id, status: { in: ["UPLOADED", "PROCESSING", "READY"] } },
      data: {
        ...(data.title !== undefined ? { title: data.title } : {}),
        ...(data.altText !== undefined ? { altText: data.altText } : {}),
      },
    });
    return result.count === 1;
  }

  async beginProcessing(id: string): Promise<boolean> {
    const result = await this.db.mediaAsset.updateMany({
      where: {
        id,
        kind: "IMAGE",
        status: "UPLOADED",
        processingAttempts: 0,
        processingToken: null,
        mimeType: { not: null },
        sizeBytes: { not: null },
        checksumSha256: { not: null },
      },
      data: { status: "PROCESSING" },
    });
    return result.count === 1;
  }

  async finishProcessing(id: string, input: unknown): Promise<boolean> {
    const dimensions = imageDimensionsSchema.parse(input);
    const result = await this.db.mediaAsset.updateMany({
      where: {
        id,
        kind: "IMAGE",
        status: "PROCESSING",
        processingToken: null,
        mimeType: { not: null },
        sizeBytes: { not: null },
        checksumSha256: { not: null },
      },
      data: { status: "READY", ...dimensions },
    });
    return result.count === 1;
  }

  async failProcessing(id: string): Promise<boolean> {
    const result = await this.db.mediaAsset.updateMany({
      where: { id, status: "PROCESSING", processingToken: null },
      data: { status: "FAILED" },
    });
    return result.count === 1;
  }
}
