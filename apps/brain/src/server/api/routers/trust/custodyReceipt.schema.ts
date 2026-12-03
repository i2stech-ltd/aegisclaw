import { z } from "zod";

export const custodyReceiptInput = z.object({
  runId: z.string().min(1).max(200),
  intentHash: z.string().min(1).max(200),
});

export const verificationState = z.object({
  ok: z.boolean(),
  reason: z.string(),
  head: z.string().nullable(),
  length: z.number().int(),
});

export const receiptLedgerEntry = z.object({
  seq: z.number().int(),
  hash: z.string(),
  root: z.string(),
  kind: z.string(),
  status: z.string().nullable(),
});

export const custodyReceiptOutput = z.object({
  available: z.boolean(),
  reason: z.string().nullable(),
  status: z.string().nullable(),
  tool: z.string().nullable(),
  risk: z.string().nullable(),
  entries: z.array(receiptLedgerEntry),
  verification: verificationState.nullable(),
});

export type CustodyReceiptInput = z.infer<typeof custodyReceiptInput>;
export type CustodyReceiptOutput = z.infer<typeof custodyReceiptOutput>;
export type ReceiptLedgerEntry = z.infer<typeof receiptLedgerEntry>;
