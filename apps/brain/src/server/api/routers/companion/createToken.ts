import { mintCompanionToken } from "~/server/api/companion-token";
import { protectedProcedure } from "~/server/api/trpc";
import { createTokenOutput } from "./createToken.schema";

export const createToken = protectedProcedure
  .output(createTokenOutput)
  .mutation(async ({ ctx }) => mintCompanionToken(ctx.session.user.id));
