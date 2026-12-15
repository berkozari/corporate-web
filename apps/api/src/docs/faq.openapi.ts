import { z } from "zod";
import {
  createFaqSchema,
  updateFaqSchema,
  faqDetailResponseSchema,
  faqListResponseSchema,
  faqTranslationInputSchema,
  faqTranslationListResponseSchema,
  faqTranslationResponseSchema,
} from "@corporate-web/contracts";

function json(input: z.ZodType, io: "input" | "output" = "output") {
  const schema = z.toJSONSchema(input, { io });
  delete schema.$schema;
  return { "application/json": { schema } };
}
function error(description: string) {
  return {
    description,
    content: { "application/json": { schema: { $ref: "#/components/schemas/ErrorResponse" } } },
  };
}
function operation(
  operationId: string,
  summary: string,
  permission: string,
  parameters: object[],
  response?: z.ZodType,
  body?: z.ZodType,
  status = "200",
) {
  return {
    tags: ["FAQs"],
    operationId,
    summary,
    description: `Requires an active ADMIN bearer session and ${permission}. Editorial data only.`,
    security: [{ BearerAuth: [] }],
    parameters,
    ...(body ? { requestBody: { required: true, content: json(body, "input") } } : {}),
    responses: {
      [status]: response
        ? { description: "Success", content: json(response) }
        : { description: "No content" },
      "400": error("Invalid request"),
      "401": error("Authentication required"),
      "403": error("Insufficient permissions"),
      "404": error("Resource not found"),
      "409": error("Relation or content conflict"),
      ...(body ? { "413": error("Payload too large") } : {}),
      "429": error("Rate limit exceeded"),
      "500": error("Unexpected server error"),
      "503": error("Dependency unavailable"),
    },
  };
}
const id = { name: "id", in: "path", required: true, schema: { type: "string", format: "uuid" } };
const locale = {
  name: "locale",
  in: "path",
  required: true,
  schema: { type: "string", enum: ["tr"] },
};
const query = (name: string, schema: object) => ({ name, in: "query", required: false, schema });
const list = [
  query("page", { type: "integer", minimum: 1, maximum: 10000, default: 1 }),
  query("limit", { type: "integer", minimum: 1, maximum: 100, default: 20 }),
  query("search", { type: "string", minLength: 1, maxLength: 100 }),
  query("isVisible", { type: "boolean" }),
  query("isFeatured", { type: "boolean" }),
  query("sortBy", {
    type: "string",
    enum: ["position", "question", "createdAt", "updatedAt"],
    default: "position",
  }),
  query("sortOrder", { type: "string", enum: ["asc", "desc"], default: "asc" }),
];
export const faqPaths = {
  "/api/v1/admin/faqs": {
    get: operation("listFaqs", "List editorial FAQs", "faqs:read", list, faqListResponseSchema),
    post: operation(
      "createFaq",
      "Create an editorial FAQ",
      "faqs:create",
      [],
      faqDetailResponseSchema,
      createFaqSchema,
      "201",
    ),
  },
  "/api/v1/admin/faqs/{id}": {
    get: operation("getFaq", "Get FAQ detail", "faqs:read", [id], faqDetailResponseSchema),
    patch: operation(
      "updateFaq",
      "Patch editorial FAQ fields",
      "faqs:update",
      [id],
      faqDetailResponseSchema,
      updateFaqSchema,
    ),
    delete: operation(
      "deleteFaq",
      "Delete FAQ, including translations",
      "faqs:delete",
      [id],
      undefined,
      undefined,
      "204",
    ),
  },
  "/api/v1/admin/faqs/{id}/translations": {
    get: operation(
      "listFaqTranslations",
      "List FAQ translations",
      "faqs:read",
      [id],
      faqTranslationListResponseSchema,
    ),
  },
  "/api/v1/admin/faqs/{id}/translations/{locale}": {
    get: operation(
      "getFaqTranslation",
      "Get Turkish FAQ translation",
      "faqs:read",
      [id, locale],
      faqTranslationResponseSchema,
    ),
    put: operation(
      "putFaqTranslation",
      "Create or replace Turkish FAQ translation",
      "faqs:update",
      [id, locale],
      faqTranslationResponseSchema,
      faqTranslationInputSchema,
    ),
    delete: operation(
      "deleteFaqTranslation",
      "Delete Turkish FAQ translation",
      "faqs:update",
      [id, locale],
      undefined,
      undefined,
      "204",
    ),
  },
};
