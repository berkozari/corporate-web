import type { RequestHandler } from "express";
import type { z } from "zod";

import type { ValidationIssue } from "@corporate-web/contracts";

import { RequestValidationError } from "../errors/request-validation.error.js";

type RequestPart = "body" | "query" | "params";

type RequestSchemas = Partial<Record<RequestPart, z.ZodType>>;

const requestParts: RequestPart[] = ["body", "query", "params"];

export function validateRequest(schemas: RequestSchemas): RequestHandler {
  return (req, res, next) => {
    const validated: Partial<Record<RequestPart, unknown>> = {};

    const issues: ValidationIssue[] = [];

    for (const part of requestParts) {
      const schema = schemas[part];

      if (!schema) {
        continue;
      }

      const result = schema.safeParse(req[part]);

      if (result.success) {
        validated[part] = result.data;
        continue;
      }

      for (const issue of result.error.issues) {
        issues.push({
          path: [
            part,
            ...issue.path.map((segment) =>
              typeof segment === "number" ? segment : String(segment),
            ),
          ],
          code: issue.code,
          message:
            issue.code === "unrecognized_keys"
              ? "Unknown fields are not allowed"
              : "Invalid field value",
        });
      }
    }

    if (issues.length > 0) {
      next(new RequestValidationError(issues.slice(0, 50)));

      return;
    }

    res.locals.validated = validated;

    next();
  };
}
