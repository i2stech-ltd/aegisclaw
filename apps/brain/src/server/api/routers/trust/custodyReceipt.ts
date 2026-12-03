import { protectedProcedure } from "~/server/api/trpc";
import { custodyReceiptInput } from "./custodyReceipt.schema";
import { readOwnReceipt } from "./receipt-data";

export const custodyReceipt = protectedProcedure
  .input(custodyReceiptInput)
  .query(({ ctx, input }) =>
    readOwnReceipt(ctx.session.user.id, input.runId, input.intentHash),
  );
