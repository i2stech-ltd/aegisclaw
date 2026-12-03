import { protectedProcedure } from "~/server/api/trpc";
import { resetAutonomy as resetAutonomyAtGuardian } from "~/server/clients/aegis-guardian";
import { brainGuardianConnection } from "./guardian-connection";
import { resetAutonomyInput, resetAutonomyOutput } from "./resetAutonomy.schema";
import { withTrustErrors } from "./trust-error";

export const resetAutonomy = protectedProcedure
  .input(resetAutonomyInput)
  .output(resetAutonomyOutput)
  .mutation(({ ctx, input }) =>
    withTrustErrors(async () =>
      resetAutonomyAtGuardian({
        ...brainGuardianConnection(),
        agentId: ctx.session.user.id,
        tool: input.tool,
      }),
    ),
  );
