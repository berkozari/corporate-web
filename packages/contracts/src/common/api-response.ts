import { z } from "zod";

export interface ApiSuccessResponse<T> {
  success: true;
  data: T;
}

export const apiErrorResponseSchema = z.strictObject({
  success: z.literal(false),

  error: z.strictObject({
    code: z.string().min(1),
    message: z.string().min(1),
    requestId: z.uuid(),
  }),
});

export type ApiErrorResponse = z.infer<typeof apiErrorResponseSchema>;

export type ApiResponse<T> = ApiSuccessResponse<T> | ApiErrorResponse;

export function createApiSuccessSchema<T extends z.ZodType>(dataSchema: T) {
  return z.strictObject({
    success: z.literal(true),
    data: dataSchema,
  });
}
