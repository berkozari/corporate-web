import { z } from "zod";
import { publicPageSitemapResponseSchema } from "@corporate-web/contracts";
const schema = z.toJSONSchema(publicPageSitemapResponseSchema);
delete schema.$schema;
export const publicPageSitemapPaths = {
  "/api/v1/public/page-sitemap": {
    get: {
      tags: ["Public Site"],
      operationId: "listPublicPageSitemap",
      summary: "List published localized CMS paths for sitemap generation",
      security: [],
      description:
        "Read-only snapshot of up to 200 published CMS records. Only resolvable public locale slugs; no internal IDs. Returns 503 if capacity is exceeded.",
      responses: {
        "200": {
          description: "Public locale paths",
          content: { "application/json": { schema } },
          headers: { "Cache-Control": { schema: { type: "string" } } },
        },
        ...Object.fromEntries(
          [400, 429, 500, 503].map((code) => [
            String(code),
            {
              description: `HTTP ${code}`,
              content: {
                "application/json": { schema: { $ref: "#/components/schemas/ErrorResponse" } },
              },
            },
          ]),
        ),
      },
    },
  },
};
