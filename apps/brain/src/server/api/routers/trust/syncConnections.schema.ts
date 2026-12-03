import { z } from "zod";

export const syncConnectionsInput = z.object({
  provider: z.string().min(1),
  toolkit: z.string().min(1),
});

export const syncedAccount = z.object({
  connectedAccountId: z.string(),
  status: z.string().nullable(),
  alias: z.string().nullable(),
  toolkit: z.string(),
  userId: z.string(),
});

export const syncConnectionsOutput = z.object({
  count: z.number().int(),
  connections: z.array(syncedAccount),
});

export type SyncConnectionsInput = z.infer<typeof syncConnectionsInput>;
