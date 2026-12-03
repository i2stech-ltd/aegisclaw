import { z } from "zod";

export const companionTokenSummary = z.object({
  id: z.string(),
  createdAt: z.date(),
  expiresAt: z.date(),
  hint: z.string().length(4),
});

export const listTokensOutput = z.array(companionTokenSummary);

export type ListTokensOutput = z.infer<typeof listTokensOutput>;
