import { z } from "zod";
import {
  replaceSiteLegalConsentSchema,
  siteLegalConsentResponseSchema,
  publicSiteConfigurationResponseSchema,
} from "@corporate-web/contracts";
function json(schema: z.ZodType, io: "input" | "output" = "output") {
  const value = z.toJSONSchema(schema, { io });
  delete value.$schema;
  return { "application/json": { schema: value } };
}
const errors = Object.fromEntries(
  [400, 401, 403, 404, 409, 413, 415, 429, 500, 503].map((code) => [
    String(code),
    {
      description: `HTTP ${code}`,
      content: { "application/json": { schema: { $ref: "#/components/schemas/ErrorResponse" } } },
    },
  ]),
);
const admin = {
  tags: ["Site Configuration"],
  security: [{ BearerAuth: [] }],
  description: "Administrator-only managed legal and consent configuration.",
};
const pub = {
  tags: ["Public Site"],
  security: [],
  description: "Published localized configuration. No private settings or storage identifiers.",
};
const ok = (schema: z.ZodType) => ({
  description: "Success",
  content: json(schema),
  headers: { "Cache-Control": { schema: { type: "string" } } },
});
export const publicSitePaths = {
  "/api/v1/admin/site-legal-consent": {
    get: {
      ...admin,
      operationId: "getSiteLegalConsent",
      summary: "Read legal configuration",
      responses: { "200": ok(siteLegalConsentResponseSchema), ...errors },
    },
    put: {
      ...admin,
      operationId: "replaceSiteLegalConsent",
      summary: "Replace legal configuration",
      requestBody: { required: true, content: json(replaceSiteLegalConsentSchema, "input") },
      responses: { "200": ok(siteLegalConsentResponseSchema), ...errors },
    },
  },
  "/api/v1/public/site-configuration/{locale}": {
    get: {
      ...pub,
      operationId: "getPublicSiteConfiguration",
      summary: "Resolve localized website configuration",
      parameters: [
        {
          name: "locale",
          in: "path",
          required: true,
          schema: { type: "string", enum: ["en", "tr"] },
        },
      ],
      responses: { "200": ok(publicSiteConfigurationResponseSchema), ...errors },
    },
  },
  "/api/v1/public/branding/{kind}": {
    get: {
      ...pub,
      operationId: "getPublicBranding",
      summary: "Read current authorized branding image",
      parameters: [
        {
          name: "kind",
          in: "path",
          required: true,
          schema: { type: "string", enum: ["logo", "favicon"] },
        },
      ],
      responses: {
        "200": {
          description: "Verified WebP image",
          content: { "image/webp": { schema: { type: "string", format: "binary" } } },
        },
        ...errors,
      },
    },
  },
};
