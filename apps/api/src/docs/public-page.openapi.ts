import { z } from "zod";
import { publicPageResponseSchema } from "@corporate-web/contracts";

const responseSchema = z.toJSONSchema(publicPageResponseSchema, { io: "input" });

delete responseSchema.$schema;

function error(description: string) {
  return {
    description,
    content: {
      "application/json": {
        schema: {
          $ref: "#/components/schemas/ErrorResponse",
        },
      },
    },
  };
}

export const publicPagePaths = {
  "/api/v1/public/pages/{locale}/{slug}/media/{mediaId}": {
    get: {
      tags: ["Pages"],
      operationId: "getPublishedPageImage",
      summary: "Read a published localized page image",
      description:
        "Returns only a READY WebP variant referenced by an enabled IMAGE or GALLERY block in the published locale. No draft or original access. No caching.",
      security: [],
      parameters: [
        {
          name: "locale",
          in: "path",
          required: true,
          schema: { type: "string", enum: ["en", "tr"] },
        },
        {
          name: "slug",
          in: "path",
          required: true,
          schema: {
            type: "string",
            minLength: 1,
            maxLength: 150,
            pattern: "^[a-z0-9]+(?:-[a-z0-9]+)*$",
          },
        },
        { name: "mediaId", in: "path", required: true, schema: { type: "string", format: "uuid" } },
      ],
      responses: {
        "200": {
          description: "Processed WebP image",
          content: { "image/webp": { schema: { type: "string", format: "binary" } } },
        },
        "404": error("Page, locale or image unavailable"),
        "429": error("Request limit exceeded"),
        "500": error("Unexpected server error"),
        "503": error("Required dependency unavailable"),
      },
    },
  },
  "/api/v1/public/pages/{locale}/{slug}": {
    get: {
      tags: ["Pages"],
      operationId: "getLocalizedPublicPage",
      summary: "Resolve published localized page content",
      description:
        "Returns only ready content in the requested locale. No cross-language fallback.",
      security: [],
      parameters: [
        {
          name: "locale",
          in: "path",
          required: true,
          schema: { type: "string", enum: ["en", "tr"] },
        },
        {
          name: "slug",
          in: "path",
          required: true,
          schema: {
            type: "string",
            minLength: 1,
            maxLength: 150,
            pattern: "^[a-z0-9]+(?:-[a-z0-9]+)*$",
          },
        },
      ],
      responses: {
        "200": {
          description: "Published localized page",
          content: {
            "application/json": {
              schema: responseSchema,
            },
          },
        },
        "404": error("Page or locale unavailable"),
        "429": error("Request limit exceeded"),
        "500": error("Unexpected server error"),
        "503": error("Required dependency unavailable"),
      },
    },
  },
};
