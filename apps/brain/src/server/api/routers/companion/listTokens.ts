import { listCompanionTokens } from "~/server/api/companion-token";
import { protectedProcedure } from "~/server/api/trpc";
import { listTokensOutput } from "./listTokens.schema";

export const listTokens = protectedProcedure
  .output(listTokensOutput)
  .query(async ({ ctx }) => listCompanionTokens(ctx.session.user.id));
