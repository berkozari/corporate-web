import { publicationReadinessResponseSchema } from "@corporate-web/contracts";
import {
  pageTranslationInputSchema,
  pageTranslationResponseSchema,
  pageTranslationListResponseSchema,
} from "@corporate-web/contracts";

import { z } from "zod";
import {
  pageMediaResponseSchema,
  pageSlugAvailabilityResponseSchema,
  RESERVED_PAGE_SLUGS,
  pageListResponseSchema,
  pageDetailResponseSchema,
  pageStatusSchema,
} from "@corporate-web/contracts";
function schema(input: z.ZodType) {
  const result = z.toJSONSchema(input);
  delete result.$schema;
  return result;
}
function json(input: object) {
  return { "application/json": { schema: input } };
}
function ok(input: z.ZodType) {
  return { description: "Success", content: json(schema(input)) };
}
function error(description: string) {
  return { description, content: json({ $ref: "#/components/schemas/ErrorResponse" }) };
}
const base = {
  tags: ["Pages"],
  security: [{ BearerAuth: [] }],
  description: "Requires an active ADMIN bearer session.",
};
const denied = {
  "400": error("Invalid request"),
  "401": error("Authentication required"),
  "403": error("Insufficient permissions"),
  "429": error("Rate limit exceeded"),
  "500": error("Unexpected server error"),
  "503": error("Required dependency unavailable"),
};
const missing = { "404": error("Page not found") };
const conflict = { "409": error("Slug or page state conflict") };
const bodyErrors = { "413": error("Payload too large"), "415": error("Unsupported media type") };
const id = { name: "id", in: "path", required: true, schema: { type: "string", format: "uuid" } };
const properties = {
  title: {
    type: "string",
    minLength: 1,
    maxLength: 255,
    description: "Trimmed, nonblank, no NUL character",
  },
  slug: {
    type: "string",
    minLength: 1,
    maxLength: 150,
    pattern: "^[a-z0-9]+(?:-[a-z0-9]+)*$",
    not: { enum: [...RESERVED_PAGE_SLUGS] },
  },
  body: { type: "string", maxLength: 100000, description: "Plain text, no NUL character" },
};

const translationLocaleParameter = {
  name: "locale",
  in: "path",
  required: true,
  schema: { type: "string", enum: ["tr"] },
};

const translationRequestBody = {
  required: true,
  content: json(schema(pageTranslationInputSchema)),
};

export const pagePaths = {
  "/api/v1/admin/pages/{id}/publication-readiness": {
    get: {
      ...base,
      operationId: "getPagePublicationReadiness",
      summary: "Inspect required locale content and media",
      parameters: [id],
      responses: {
        "200": ok(publicationReadinessResponseSchema),
        ...denied,
        ...missing,
      },
    },
  },

  "/api/v1/admin/pages/{id}/translations": {
    get: {
      ...base,
      operationId: "listPageTranslations",
      summary: "List stored page translations",
      parameters: [id],
      responses: {
        "200": ok(pageTranslationListResponseSchema),
        ...denied,
        ...missing,
      },
    },
  },
  "/api/v1/admin/pages/{id}/translations/{locale}": {
    get: {
      ...base,
      operationId: "getPageTranslation",
      summary: "Get a page translation",
      parameters: [id, translationLocaleParameter],
      responses: {
        "200": ok(pageTranslationResponseSchema),
        ...denied,
        ...missing,
      },
    },
    post: {
      ...base,
      operationId: "createPageTranslation",
      summary: "Create a draft page translation",
      parameters: [id, translationLocaleParameter],
      requestBody: translationRequestBody,
      responses: {
        "201": ok(pageTranslationResponseSchema),
        ...denied,
        ...missing,
        ...conflict,
        ...bodyErrors,
      },
    },
    put: {
      ...base,
      operationId: "replacePageTranslation",
      summary: "Replace a draft page translation",
      parameters: [id, translationLocaleParameter],
      requestBody: translationRequestBody,
      responses: {
        "200": ok(pageTranslationResponseSchema),
        ...denied,
        ...missing,
        ...conflict,
        ...bodyErrors,
      },
    },
    delete: {
      ...base,
      operationId: "deletePageTranslation",
      summary: "Delete a draft page translation",
      parameters: [id, translationLocaleParameter],
      responses: {
        "204": { description: "Translation deleted" },
        ...denied,
        ...missing,
        ...conflict,
      },
    },
  },

  "/api/v1/admin/pages": {
    get: {
      ...base,
      operationId: "listAdminPages",
      summary: "List CMS pages",
      parameters: [
        {
          name: "page",
          in: "query",
          schema: { type: "integer", minimum: 1, maximum: 10000, default: 1 },
        },
        {
          name: "limit",
          in: "query",
          schema: { type: "integer", minimum: 1, maximum: 100, default: 20 },
        },
        { name: "search", in: "query", schema: { type: "string", minLength: 1, maxLength: 100 } },
        { name: "status", in: "query", schema: schema(pageStatusSchema) },
        {
          name: "sortBy",
          in: "query",
          schema: {
            type: "string",
            enum: ["createdAt", "updatedAt", "title", "slug"],
            default: "updatedAt",
          },
        },
        {
          name: "sortOrder",
          in: "query",
          schema: { type: "string", enum: ["asc", "desc"], default: "desc" },
        },
      ],
      responses: { "200": ok(pageListResponseSchema), ...denied },
    },
    post: {
      ...base,
      operationId: "createAdminPage",
      summary: "Create a draft page",
      requestBody: {
        required: true,
        content: json({
          type: "object",
          additionalProperties: false,
          required: ["title", "slug"],
          properties: { ...properties, body: { ...properties.body, default: "" } },
        }),
      },
      responses: { "201": ok(pageDetailResponseSchema), ...denied, ...conflict, ...bodyErrors },
    },
  },
  "/api/v1/admin/pages/slug-availability": {
    get: {
      ...base,
      operationId: "checkAdminPageSlug",
      summary: "Check page slug availability",
      description:
        "Administrator only. Provide exactly one of title or slug; optional excludePageId is an edit hint. Suggestions are advisory and not reserved.",
      parameters: [
        { name: "title", in: "query", schema: { type: "string", minLength: 1, maxLength: 255 } },
        {
          name: "slug",
          in: "query",
          schema: {
            type: "string",
            minLength: 1,
            maxLength: 150,
            pattern: "^[a-z0-9]+(?:-[a-z0-9]+)*$",
          },
        },
        { name: "excludePageId", in: "query", schema: { type: "string", format: "uuid" } },
      ],
      responses: { "200": ok(pageSlugAvailabilityResponseSchema), ...denied },
    },
  },
  "/api/v1/admin/pages/{id}/publish": {
    post: {
      ...base,
      operationId: "publishAdminPage",
      summary: "Publish a draft page",
      description:
        "Requires pages:publish. Sets server publication timestamp. Duplicate or reserved slug transitions return 409. All enabled blocks and required EN/TR translations must be ready with valid media references. Incomplete content returns PAGE_BLOCK_NOT_READY or PAGE_TRANSLATION_NOT_READY (409).",
      parameters: [id],
      requestBody: {
        required: false,
        content: json({ type: "object", additionalProperties: false, maxProperties: 0 }),
      },
      responses: {
        "200": ok(pageDetailResponseSchema),
        ...denied,
        ...missing,
        ...conflict,
        ...bodyErrors,
      },
    },
  },
  "/api/v1/admin/pages/{id}/unpublish": {
    post: {
      ...base,
      operationId: "unpublishAdminPage",
      summary: "Unpublish a page",
      description:
        "Requires pages:publish. Clears publication timestamp and returns to draft. Repeated unpublish returns 409.",
      parameters: [id],
      requestBody: {
        required: false,
        content: json({ type: "object", additionalProperties: false, maxProperties: 0 }),
      },
      responses: {
        "200": ok(pageDetailResponseSchema),
        ...denied,
        ...missing,
        ...conflict,
        ...bodyErrors,
      },
    },
  },
  "/api/v1/admin/pages/{id}/seo": {
    patch: {
      ...base,
      operationId: "updateAdminPageSeo",
      summary: "Update draft SEO metadata",
      description:
        "Requires pages:update. Partial update; null clears a field. Blank strings and unknown fields are rejected.",
      parameters: [id],
      requestBody: {
        required: true,
        content: json({
          type: "object",
          additionalProperties: false,
          minProperties: 1,
          properties: {
            seoTitle: { type: ["string", "null"], minLength: 1, maxLength: 255 },
            seoDescription: { type: ["string", "null"], minLength: 1, maxLength: 500 },
          },
        }),
      },
      responses: {
        "200": ok(pageDetailResponseSchema),
        ...denied,
        ...missing,
        ...conflict,
        ...bodyErrors,
      },
    },
  },
  "/api/v1/admin/pages/{id}/media": {
    get: {
      ...base,
      operationId: "getAdminPageMedia",
      summary: "Get page image references",
      parameters: [id],
      responses: { "200": ok(pageMediaResponseSchema), ...denied, ...missing },
    },
    patch: {
      ...base,
      operationId: "updateAdminPageMedia",
      summary: "Update draft image references",
      parameters: [id],
      requestBody: {
        required: true,
        content: json({
          type: "object",
          additionalProperties: false,
          minProperties: 1,
          properties: {
            coverMediaId: { type: ["string", "null"], format: "uuid" },
            ogMediaId: { type: ["string", "null"], format: "uuid" },
          },
        }),
      },
      responses: {
        "200": ok(pageMediaResponseSchema),
        ...denied,
        ...missing,
        ...conflict,
        ...bodyErrors,
      },
    },
  },
  "/api/v1/admin/pages/{id}": {
    get: {
      ...base,
      operationId: "getAdminPage",
      summary: "Get CMS page details",
      parameters: [id],
      responses: { "200": ok(pageDetailResponseSchema), ...denied, ...missing },
    },
    patch: {
      ...base,
      operationId: "updateAdminPage",
      summary: "Update a draft page",
      parameters: [id],
      requestBody: {
        required: true,
        content: json({
          type: "object",
          additionalProperties: false,
          minProperties: 1,
          properties,
        }),
      },
      responses: {
        "200": ok(pageDetailResponseSchema),
        ...denied,
        ...missing,
        ...conflict,
        ...bodyErrors,
      },
    },
    delete: {
      ...base,
      operationId: "deleteAdminPage",
      summary: "Delete a draft page",
      parameters: [id],
      responses: { "204": { description: "Page deleted" }, ...denied, ...missing, ...conflict },
    },
  },
};
