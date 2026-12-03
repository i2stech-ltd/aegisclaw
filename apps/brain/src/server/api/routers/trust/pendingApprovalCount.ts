import { protectedProcedure } from "~/server/api/trpc";
import { listOwnApprovals } from "./approval-data";

/** Navbar badge only. Failures degrade to zero so navigation stays usable. */
export const pendingApprovalCount = protectedProcedure.query(
  async ({ ctx }) => {
    try {
      return { count: (await listOwnApprovals(ctx.session.user.id)).length };
    } catch {
      return { count: 0 };
    }
  },
);
