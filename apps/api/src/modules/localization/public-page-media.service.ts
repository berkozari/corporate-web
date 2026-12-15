import { z } from "zod";
import { publicPageParamsSchema, type PageBlockContent } from "@corporate-web/contracts";
import { AppError } from "../../utils/app-error.js";
import { prisma } from "../../lib/prisma.js";
import { PublicPageRepository } from "./public-page.repository.js";
import { readAuthorizedPublicImage } from "../media/public-image-delivery.js";

export const publicPageMediaParamsSchema = publicPageParamsSchema.extend({ mediaId: z.uuidv4() });
// Binary integrity checks are shared with published blog media.

function missing(): never {
  throw new AppError("Media not found", 404, "NOT_FOUND");
}

export function hasPublicImage(blocks: PageBlockContent[], id: string): boolean {
  return blocks.some((block) => {
    if (block.type === "IMAGE") return block.data.mediaId === id;
    if (block.type === "GALLERY") return block.data.images.some((image) => image.mediaId === id);
    return false;
  });
}

export async function readPublicPageMedia(input: unknown): Promise<Buffer> {
  const params = publicPageMediaParamsSchema.safeParse(input);
  if (!params.success) return missing();
  const { locale, slug } = params.data;
  const id = params.data.mediaId.toLowerCase();
  const page = await new PublicPageRepository(prisma).resolve(locale, slug);
  if (!page || !hasPublicImage(page.blocks, id)) return missing();
  return readAuthorizedPublicImage(id);
}
