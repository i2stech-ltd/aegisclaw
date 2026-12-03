import { z } from "zod";

export const guardianErrorCandidateWire = z.object({
  connected_account_id: z.string(),
  alias: z.string().nullable().optional(),
});
export type GuardianErrorCandidateWire = z.infer<
  typeof guardianErrorCandidateWire
>;

export const guardianErrorCandidate = z.object({
  connectedAccountId: z.string(),
  alias: z.string().nullable(),
});
export type GuardianErrorCandidate = z.infer<typeof guardianErrorCandidate>;

export const guardianErrorDetail = z.object({
  reason: z.string(),
  candidates: z.array(guardianErrorCandidate),
});

export type GuardianErrorDetail = z.infer<typeof guardianErrorDetail>;

export const guardianErrorEnvelope = z.object({
  guardianError: guardianErrorDetail.nullable().optional(),
});
