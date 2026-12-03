import { revokeCompanionToken } from "~/server/api/companion-token";
import { protectedProcedure } from "~/server/api/trpc";
import {
  revokeTokenInput,
  revokeTokenOutput,
} from "./revokeToken.schema";

export const revokeToken = protectedProcedure
  .input(revokeTokenInput)
  .output(revokeTokenOutput)
  .mutation(async ({ ctx, input }) =>
    revokeCompanionToken(ctx.session.user.id, input.id),
  );
