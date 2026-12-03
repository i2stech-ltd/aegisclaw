import { z } from "zod";

export const cancelApprovalInput = z.object({
  intentHash: z.string().min(1),
  reason: z.string().max(200).optional(),
});

export const cancelApprovalOutput = z.object({
  ledgerSeq: z.number().int(),
  status: z.literal("cancelled"),
});

export type CancelApprovalInput = z.infer<typeof cancelApprovalInput>;
