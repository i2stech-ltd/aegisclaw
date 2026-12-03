import { z } from "zod";

export const resetAutonomyInput = z.object({
  tool: z.string().min(1).optional(),
});

export const resetAutonomyOutput = z.object({
  tool: z.string(),
  resetAt: z.number().int(),
  ledgerSeq: z.number().int(),
});

export type ResetAutonomyInput = z.infer<typeof resetAutonomyInput>;
