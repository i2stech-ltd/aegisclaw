import { z } from "zod";

export const pendingApprovalItem = z.object({
  intentHash: z.string(),
  runId: z.string(),
  tool: z.string(),
  target: z.string(),
  risk: z.string(),
  agentId: z.string(),
  expiry: z.number().int().nullable(),
  runStatus: z.string(),
});

export const pendingApprovalsOutput = z.object({
  items: z.array(pendingApprovalItem),
  missionControlUrl: z.string().url(),
});

export type PendingApprovalItem = z.infer<typeof pendingApprovalItem>;
