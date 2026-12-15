import { isBlogDocument } from "@corporate-web/contracts";
import { env } from "../src/config/env.js";
import { prisma } from "../src/lib/prisma.js";

async function main() {
  const target = new URL(env.DATABASE_URL);
  if (
    env.NODE_ENV === "production" ||
    !["localhost", "127.0.0.1", "[::1]"].includes(target.hostname) ||
    target.port !== "5435" ||
    !["/corporate_web", "/corporate_web_test"].includes(target.pathname)
  ) {
    throw new Error("Local development database required");
  }
  let checked = 0;
  let invalid = 0;
  const report = (id: string, locale: string, body: unknown) => {
    checked++;
    if (isBlogDocument(body)) return;
    invalid++;
    if (invalid <= 50) console.error(`[BLOG_DOCUMENT_AUDIT] INVALID postId=${id} locale=${locale}`);
  };
  let last: string | undefined;
  for (;;) {
    const rows: { id: string; body: unknown }[] = await prisma.blogPost.findMany({
      where: last ? { id: { gt: last } } : {},
      orderBy: { id: "asc" },
      take: 50,
      select: { id: true, body: true },
    });
    if (!rows.length) break;
    for (const row of rows) report(row.id, "en", row.body);
    last = rows.at(-1)?.id;
  }
  last = undefined;
  // Only TR is permitted by the existing database constraint, hence postId is unique here.
  for (;;) {
    const rows: { postId: string; body: unknown }[] = await prisma.blogPostTranslation.findMany({
      where: { locale: "tr", ...(last ? { postId: { gt: last } } : {}) },
      orderBy: { postId: "asc" },
      take: 50,
      select: { postId: true, body: true },
    });
    if (!rows.length) break;
    for (const row of rows) report(row.postId, "tr", row.body);
    last = rows.at(-1)?.postId;
  }
  console.log(
    `[BLOG_DOCUMENT_AUDIT] ${invalid ? "FAIL" : "PASS"}: ${checked} documents checked, ${invalid} invalid; read-only`,
  );
  if (invalid) process.exitCode = 1;
}
void main()
  .catch(() => {
    console.error("[BLOG_DOCUMENT_AUDIT] Unable to complete read-only audit");
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
