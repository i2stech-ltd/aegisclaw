import { protectedProcedure } from "~/server/api/trpc";
import { readOwnReplay } from "./receipt-data";
import { replayReceiptInput } from "./replayReceipt.schema";

export const replayReceipt = protectedProcedure
  .input(replayReceiptInput)
  .query(({ ctx, input }) =>
    readOwnReplay(ctx.session.user.id, input.runId, input.intentHash),
  );
