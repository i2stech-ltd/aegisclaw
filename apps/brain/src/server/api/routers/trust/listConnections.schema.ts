import { z } from "zod";

export const guardianConnection = z.object({
  connectedAccountId: z.string(),
  provider: z.string(),
  toolkit: z.string(),
  status: z.string(),
  alias: z.string().nullable(),
  upstreamRevoked: z.boolean().nullable(),
  revokeJobId: z.string().nullable(),
  updatedAt: z.number().int(),
});

export const listConnectionsOutput = z.object({
  connections: z.array(guardianConnection),
});

export type GuardianConnectionView = z.infer<typeof guardianConnection>;
