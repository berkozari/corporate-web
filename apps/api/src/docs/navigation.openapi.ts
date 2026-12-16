import { z } from "zod";
import {
  createNavigationMenuSchema,
  replaceNavigationMenuSchema,
  navigationMenuResponseSchema,
  navigationMenuListResponseSchema,
} from "@corporate-web/contracts";
function json(input: z.ZodType, io: "input" | "output" = "output") {
  const schema = z.toJSONSchema(input, { io });
  delete schema.$schema;
  return { "application/json": { schema } };
}
const id = { name: "id", in: "path", required: true, schema: { type: "string", format: "uuid" } };
const errors = Object.fromEntries(
  [400, 401, 403, 404, 409, 413, 429, 500, 503].map((status) => [
    String(status),
    {
      description: `HTTP ${status}`,
      content: { "application/json": { schema: { $ref: "#/components/schemas/ErrorResponse" } } },
    },
  ]),
);
function operation(
  operationId: string,
  summary: string,
  response: z.ZodType,
  parameters: object[],
  body?: z.ZodType,
  code = "200",
) {
  return {
    tags: ["Navigation"],
    operationId,
    summary,
    description:
      "ADMIN only. Replacement uses the current menu version and an atomic complete tree snapshot. Array order defines sibling positions.",
    security: [{ BearerAuth: [] }],
    parameters,
    ...(body ? { requestBody: { required: true, content: json(body, "input") } } : {}),
    responses: {
      [code]: {
        description: "Success",
        content: json(response),
        headers: { "Cache-Control": { schema: { type: "string", const: "private, no-store" } } },
      },
      ...errors,
    },
  };
}
const base = "/api/v1/admin/navigation/menus";
export const navigationPaths = {
  [base]: {
    get: operation("listNavigationMenus", "List menus", navigationMenuListResponseSchema, []),
    post: operation(
      "createNavigationMenu",
      "Create disabled menu",
      navigationMenuResponseSchema,
      [],
      createNavigationMenuSchema,
      "201",
    ),
  },
  [`${base}/{id}`]: {
    get: operation("getNavigationMenu", "Read menu tree", navigationMenuResponseSchema, [id]),
    put: operation(
      "replaceNavigationMenu",
      "Replace menu tree",
      navigationMenuResponseSchema,
      [id],
      replaceNavigationMenuSchema,
    ),
  },
};
