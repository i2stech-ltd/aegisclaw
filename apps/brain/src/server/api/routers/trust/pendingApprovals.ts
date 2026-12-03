import { TRPCError } from "@trpc/server";
import { ZodError } from "zod";
import { protectedProcedure } from "~/server/api/trpc";
import { listOwnApprovals } from "./approval-data";
import { guardianUiUrl } from "./guardian-ui-url";

export const pendingApprovals = protectedProcedure.query(async ({ ctx }) => {
  try {
    return {
      items: await listOwnApprovals(ctx.session.user.id),
      missionControlUrl: guardianUiUrl(),
    };
  } catch (error) {
    if (error instanceof ZodError) {
      throw new TRPCError({
        code: "INTERNAL_SERVER_ERROR",
        message: "Guardian returned an invalid approval response.",
      });
    }
    throw new TRPCError({
      code: "INTERNAL_SERVER_ERROR",
      message: "Guardian unreachable — approvals could not be loaded.",
    });
  }
});
