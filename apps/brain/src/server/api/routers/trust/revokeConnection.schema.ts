import { z } from "zod";

export const revokeConnectionInput = z.object({
  provider: z.string().min(1),
  toolkit: z.string().min(1),
  connectedAccountId: z.string().min(1).optional(),
  reason: z.string().max(200).optional(),
});

export const revokeConnectionOutput = z.object({
  connectedAccountId: z.string(),
  upstreamRevoked: z.boolean().nullable(),
  revokeJobId: z.string().nullable(),
  ledgerSeq: z.number().int(),
});

export type RevokeConnectionInput = z.infer<typeof revokeConnectionInput>;
