const group = { type: "string", enum: ["GENERAL", "SEO", "CONTACT", "SYSTEM"] };
const key = {
  type: "string",
  minLength: 3,
  maxLength: 150,
  pattern: "^[a-z][a-zA-Z0-9]*(\\.[a-z][a-zA-Z0-9]*)+$",
};
const description = { type: ["string", "null"], maxLength: 500, minLength: 1 };
const value = { not: { type: "null" } };
const setting = {
  type: "object",
  additionalProperties: false,
  required: ["id", "key", "value", "group", "description", "isPublic", "createdAt", "updatedAt"],
  properties: {
    id: { type: "string", format: "uuid" },
    key,
    value: {},
    group,
    description,
    isPublic: { type: "boolean" },
    createdAt: { type: "string", format: "date-time" },
    updatedAt: { type: "string", format: "date-time" },
  },
};
function json(schema: object) {
  return { "application/json": { schema } };
}
function error(description: string) {
  return { description, content: json({ $ref: "#/components/schemas/ErrorResponse" }) };
}
function success(data: object, paginated = false) {
  const meta = {
    type: "object",
    required: ["pagination"],
    properties: {
      pagination: {
        type: "object",
        required: ["page", "limit", "total", "totalPages", "hasNextPage", "hasPreviousPage"],
        properties: {
          page: { type: "integer" },
          limit: { type: "integer" },
          total: { type: "integer" },
          totalPages: { type: "integer" },
          hasNextPage: { type: "boolean" },
          hasPreviousPage: { type: "boolean" },
        },
      },
    },
  };
  return {
    description: "Success",
    content: json({
      type: "object",
      required: paginated ? ["success", "data", "meta"] : ["success", "data"],
      properties: { success: { const: true }, data, ...(paginated ? { meta } : {}) },
    }),
  };
}
const base = {
  tags: ["System Settings"],
  security: [{ BearerAuth: [] }],
  description:
    "Requires the current ADMIN role and an active bearer session. Cookies alone do not authorize this operation.",
};
const denied = {
  "400": error("Invalid request"),
  "401": error("Authentication required"),
  "403": error("Insufficient permissions"),
  "500": error("Unexpected server error"),
  "503": error("Required dependency unavailable"),
};
const mutations = { ...denied, "429": error("Rate limit exceeded") };
const missing = { "404": error("Setting not found") };
const keyParameter = { name: "key", in: "path", required: true, schema: key };
function body(properties: object, required: string[], minProperties: number) {
  return {
    required: true,
    content: json({
      type: "object",
      additionalProperties: false,
      properties,
      required,
      minProperties,
    }),
  };
}
export const systemSettingPaths = {
  "/api/v1/admin/settings": {
    get: {
      ...base,
      operationId: "listAdminSettings",
      summary: "List system settings",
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
        { name: "group", in: "query", schema: group },
        {
          name: "sortBy",
          in: "query",
          schema: { type: "string", enum: ["key", "createdAt", "updatedAt"], default: "key" },
        },
        {
          name: "sortOrder",
          in: "query",
          schema: { type: "string", enum: ["asc", "desc"], default: "asc" },
        },
      ],
      responses: { "200": success({ type: "array", items: setting }, true), ...denied },
    },
    post: {
      ...base,
      operationId: "createAdminSetting",
      summary: "Create a system setting",
      description:
        "The site.configuration key is reserved for the dedicated configuration endpoint.",
      requestBody: body(
        { key, value, group: { ...group, default: "GENERAL" }, description },
        ["key", "value"],
        2,
      ),
      responses: {
        "201": success(setting),
        ...mutations,
        "409": error("Setting already exists or is managed by Site Configuration"),
        "413": error("Payload too large"),
        "415": error("Unsupported media type"),
      },
    },
  },
  "/api/v1/admin/settings/{key}": {
    get: {
      ...base,
      operationId: "getAdminSetting",
      summary: "Get a system setting",
      parameters: [keyParameter],
      responses: { "200": success(setting), ...denied, ...missing },
    },
    patch: {
      ...base,
      operationId: "updateAdminSetting",
      summary: "Update a system setting",
      description: "The site.configuration key is read-only here.",
      parameters: [keyParameter],
      requestBody: body({ value, group, description }, [], 1),
      responses: {
        "200": success(setting),
        ...mutations,
        ...missing,
        "409": error("Managed setting"),
        "413": error("Payload too large"),
        "415": error("Unsupported media type"),
      },
    },
    delete: {
      ...base,
      operationId: "deleteAdminSetting",
      summary: "Delete a system setting",
      description: "The site.configuration key is read-only here.",
      parameters: [keyParameter],
      responses: {
        "204": { description: "Setting deleted" },
        ...mutations,
        ...missing,
        "409": error("Managed setting"),
      },
    },
  },
};
