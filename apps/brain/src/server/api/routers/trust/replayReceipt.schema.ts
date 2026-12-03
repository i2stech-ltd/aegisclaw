import type { z } from "zod";
import { custodyReceiptInput } from "./custodyReceipt.schema";

export const replayReceiptInput = custodyReceiptInput;

export type ReplayReceiptInput = z.infer<typeof replayReceiptInput>;
