import { z } from "zod";

export const revokeTokenInput = z.object({
  id: z.string().min(1),
});

export const revokeTokenOutput = z.object({
  ok: z.literal(true),
});

export type RevokeTokenInput = z.infer<typeof revokeTokenInput>;
