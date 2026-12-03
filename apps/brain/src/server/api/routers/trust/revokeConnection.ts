import { protectedProcedure } from "~/server/api/trpc";
import { revokeConnection as revokeConnectionAtGuardian } from "~/server/clients/aegis-guardian";
import { brainGuardianConnection } from "./guardian-connection";
import {
  revokeConnectionInput,
  revokeConnectionOutput,
} from "./revokeConnection.schema";
import { withTrustErrors } from "./trust-error";

export const revokeConnection = protectedProcedure
  .input(revokeConnectionInput)
  .output(revokeConnectionOutput)
  .mutation(({ ctx, input }) =>
    withTrustErrors(async () =>
      revokeConnectionAtGuardian({
        ...brainGuardianConnection(),
        agentId: ctx.session.user.id,
        provider: input.provider,
        toolkit: input.toolkit,
        connectedAccountId: input.connectedAccountId,
        reason: input.reason,
      }),
    ),
  );
