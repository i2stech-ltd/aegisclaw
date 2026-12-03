import { protectedProcedure } from "~/server/api/trpc";
import { authorizeComposioToolkit } from "~/server/clients/composio";
import { getAuthLinkInput } from "./getAuthLink.schema";

export const getAuthLink = protectedProcedure
  .input(getAuthLinkInput)
  .mutation(({ ctx, input }) =>
    authorizeComposioToolkit(input.toolkit, ctx.session.user.id),
  );
