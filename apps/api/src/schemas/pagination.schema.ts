import { z } from "zod";

function integerQuerySchema(min: number, max: number) {
  return z
    .union([
      z.number(),
      z
        .string()
        .regex(/^[1-9]\d*$/)
        .transform(Number),
    ])
    .pipe(z.number().int().min(min).max(max));
}

export const paginationQueryShape = {
  page: integerQuerySchema(1, 10000).default(1),
  limit: integerQuerySchema(1, 100).default(20),
};

export const paginationQuerySchema = z.strictObject(paginationQueryShape);

export const sortOrderSchema = z.enum(["asc", "desc"]);

export type PaginationQuery = z.infer<typeof paginationQuerySchema>;
