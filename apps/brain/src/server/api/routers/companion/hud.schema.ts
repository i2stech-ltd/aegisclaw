import { z } from "zod";

export const companionApprovalSummary = z.object({
  id: z.string(),
  kind: z.string(),
  redactedTarget: z.string(),
  createdAt: z.string(),
});

export const hudOutput = z.object({
  paired: z.literal(true),
  pendingApprovalCount: z.number().int().nonnegative(),
  pendingApprovals: z.array(companionApprovalSummary),
  receiptsUrl: z.string().url(),
});

export type HudOutput = z.infer<typeof hudOutput>;
