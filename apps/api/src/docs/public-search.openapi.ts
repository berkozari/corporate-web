import { z } from "zod";
import { rankedContentSearchResponseSchema } from "@corporate-web/contracts";
const response = z.toJSONSchema(rankedContentSearchResponseSchema);
delete response.$schema;
const errors = Object.fromEntries(
  [400, 429, 500, 503].map((code) => [
    String(code),
    {
      description: `HTTP ${code}`,
      content: { "application/json": { schema: { $ref: "#/components/schemas/ErrorResponse" } } },
    },
  ]),
);
export const publicSearchPaths = {
  "/api/v1/public/search": {
    get: {
      tags: ["Search"],
      operationId: "searchPublishedContent",
      summary: "Search published localized pages and blog posts",
      description:
        "Relevance descending, then content kind and UUID ascending. Taxonomy filters use published blog snapshots and combine with AND. Plain text snippets, no markup. Up to 20 pages; hasNext indicates another accessible page, not a total. No locale fallback. Narrow overly broad searches when the scan budget is exceeded.",
      security: [],
      parameters: [
        {
          name: "locale",
          in: "query",
          required: true,
          schema: { type: "string", enum: ["en", "tr"] },
        },
        {
          name: "query",
          in: "query",
          required: true,
          schema: { type: "string", minLength: 2, maxLength: 160 },
        },
        {
          name: "kind",
          in: "query",
          schema: { type: "string", enum: ["ALL", "PAGE", "BLOG"], default: "ALL" },
        },
        { name: "categoryId", in: "query", schema: { type: "string", format: "uuid" } },
        { name: "tagId", in: "query", schema: { type: "string", format: "uuid" } },
        {
          name: "page",
          in: "query",
          schema: { type: "integer", minimum: 1, maximum: 20, default: 1 },
        },
        {
          name: "limit",
          in: "query",
          schema: { type: "integer", minimum: 1, maximum: 20, default: 10 },
        },
      ],
      responses: {
        "200": {
          description: "Ranked validated search results",
          content: { "application/json": { schema: response } },
        },
        ...errors,
      },
    },
  },
};
