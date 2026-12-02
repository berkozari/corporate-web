import { z } from "zod";

export const redisEnvSchema = z.object({
  REDIS_URL: z
    .string()
    .min(1)
    .refine(
      (value) => {
        if (!URL.canParse(value)) {
          return false;
        }

        const url = new URL(value);

        return (url.protocol === "redis:" || url.protocol === "rediss:") && url.hostname.length > 0;
      },
      {
        message: "Invalid Redis connection URL",
      },
    ),
});
