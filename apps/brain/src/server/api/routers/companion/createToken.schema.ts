import { z } from "zod";

export const createTokenOutput = z.object({
  id: z.string(),
  token: z.string(),
  expiresAt: z.date(),
});

export type CreateTokenOutput = z.infer<typeof createTokenOutput>;
