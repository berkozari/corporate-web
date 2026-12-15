import { z } from "zod";
import {
  createTestimonialSchema,
  updateTestimonialSchema,
  testimonialDetailResponseSchema,
  testimonialListResponseSchema,
  testimonialTranslationInputSchema,
  testimonialTranslationListResponseSchema,
  testimonialTranslationResponseSchema,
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
    tags: ["Testimonials"],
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
  query("clientId", { type: "string", format: "uuid" }),
  query("sortBy", {
    type: "string",
    enum: ["position", "authorName", "authorRole", "createdAt", "updatedAt"],
    default: "position",
  }),
  query("sortOrder", { type: "string", enum: ["asc", "desc"], default: "asc" }),
];
export const testimonialPaths = {
  "/api/v1/admin/testimonials": {
    get: operation(
      "listTestimonials",
      "List editorial testimonials",
      "testimonials:read",
      list,
      testimonialListResponseSchema,
    ),
    post: operation(
      "createTestimonial",
      "Create an editorial testimonial",
      "testimonials:create",
      [],
      testimonialDetailResponseSchema,
      createTestimonialSchema,
      "201",
    ),
  },
  "/api/v1/admin/testimonials/{id}": {
    get: operation(
      "getTestimonial",
      "Get testimonial detail",
      "testimonials:read",
      [id],
      testimonialDetailResponseSchema,
    ),
    patch: operation(
      "updateTestimonial",
      "Patch editorial testimonial fields",
      "testimonials:update",
      [id],
      testimonialDetailResponseSchema,
      updateTestimonialSchema,
    ),
    delete: operation(
      "deleteTestimonial",
      "Delete testimonial, including translations",
      "testimonials:delete",
      [id],
      undefined,
      undefined,
      "204",
    ),
  },
  "/api/v1/admin/testimonials/{id}/translations": {
    get: operation(
      "listTestimonialTranslations",
      "List testimonial translations",
      "testimonials:read",
      [id],
      testimonialTranslationListResponseSchema,
    ),
  },
  "/api/v1/admin/testimonials/{id}/translations/{locale}": {
    get: operation(
      "getTestimonialTranslation",
      "Get Turkish testimonial translation",
      "testimonials:read",
      [id, locale],
      testimonialTranslationResponseSchema,
    ),
    put: operation(
      "putTestimonialTranslation",
      "Create or replace Turkish testimonial translation",
      "testimonials:update",
      [id, locale],
      testimonialTranslationResponseSchema,
      testimonialTranslationInputSchema,
    ),
    delete: operation(
      "deleteTestimonialTranslation",
      "Delete Turkish testimonial translation",
      "testimonials:update",
      [id, locale],
      undefined,
      undefined,
      "204",
    ),
  },
};
