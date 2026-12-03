import { protectedProcedure } from "~/server/api/trpc";
import { revokeCapability as revokeCapabilityAtGuardian } from "~/server/clients/aegis-guardian";
import { brainGuardianConnection } from "./guardian-connection";
import {
  revokeCapabilityInput,
  revokeCapabilityOutput,
} from "./revokeCapability.schema";
import { withTrustErrors } from "./trust-error";

export const revokeCapability = protectedProcedure
  .input(revokeCapabilityInput)
  .output(revokeCapabilityOutput)
  .mutation(({ ctx, input }) =>
    withTrustErrors(async () =>
      revokeCapabilityAtGuardian({
        ...brainGuardianConnection(),
        agentId: ctx.session.user.id,
        intentHash: input.intentHash,
        reason: input.reason,
      }),
    ),
  );
