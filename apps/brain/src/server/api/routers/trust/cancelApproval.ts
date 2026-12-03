import { protectedProcedure } from "~/server/api/trpc";
import { cancelApproval as cancelApprovalAtGuardian } from "~/server/clients/aegis-guardian";
import { cancelApprovalInput, cancelApprovalOutput } from "./cancelApproval.schema";
import { brainGuardianConnection } from "./guardian-connection";
import { withTrustErrors } from "./trust-error";

export const cancelApproval = protectedProcedure
  .input(cancelApprovalInput)
  .output(cancelApprovalOutput)
  .mutation(({ ctx, input }) =>
    withTrustErrors(async () =>
      cancelApprovalAtGuardian({
        ...brainGuardianConnection(),
        agentId: ctx.session.user.id,
        intentHash: input.intentHash,
        reason: input.reason,
      }),
    ),
  );
