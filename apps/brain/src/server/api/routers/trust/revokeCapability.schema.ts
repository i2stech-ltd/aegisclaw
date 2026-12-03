import { z } from "zod";

export const revokeCapabilityInput = z.object({
  intentHash: z.string().min(1),
  reason: z.string().max(200).optional(),
});

export const revokeCapabilityOutput = z.object({
  ledgerSeq: z.number().int(),
  status: z.literal("revoked"),
});

export type RevokeCapabilityInput = z.infer<typeof revokeCapabilityInput>;
