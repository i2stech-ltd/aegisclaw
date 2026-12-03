import { protectedProcedure } from "~/server/api/trpc";
import { listConnections as listConnectionsAtGuardian } from "~/server/clients/aegis-guardian";
import { brainGuardianConnection } from "./guardian-connection";
import { listConnectionsOutput } from "./listConnections.schema";
import { withTrustErrors } from "./trust-error";

export const listConnections = protectedProcedure
  .output(listConnectionsOutput)
  .query(({ ctx }) =>
    withTrustErrors(async () =>
      listConnectionsAtGuardian({
        ...brainGuardianConnection(),
        agentId: ctx.session.user.id,
      }),
    ),
  );
