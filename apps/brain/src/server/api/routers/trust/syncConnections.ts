import { protectedProcedure } from "~/server/api/trpc";
import { syncConnections as syncConnectionsAtGuardian } from "~/server/clients/aegis-guardian";
import { brainGuardianConnection } from "./guardian-connection";
import {
  syncConnectionsInput,
  syncConnectionsOutput,
} from "./syncConnections.schema";
import { withTrustErrors } from "./trust-error";

export const syncConnections = protectedProcedure
  .input(syncConnectionsInput)
  .output(syncConnectionsOutput)
  .mutation(({ ctx, input }) =>
    withTrustErrors(async () =>
      syncConnectionsAtGuardian({
        ...brainGuardianConnection(),
        agentId: ctx.session.user.id,
        provider: input.provider,
        toolkit: input.toolkit,
      }),
    ),
  );
