import { TRPCError } from "@trpc/server";
import moment from "moment";
import { buildCompanionHud } from "../../../../companion-hud.mjs";
import { hasCompanionScope } from "../../../../companion-token.mjs";
import { companionProcedure } from "~/server/api/trpc";
import { listOwnApprovals, redactTarget } from "../trust/approval-data";
import type { PendingApprovalItem } from "../trust/pendingApprovals.schema";
import { hudOutput } from "./hud.schema";
import { receiptsUrl } from "./receipts-url";

export const hud = companionProcedure
  .output(hudOutput)
  .query(async ({ ctx }) => {
    if (!hasCompanionScope(ctx.companion, "trust:read")) {
      throw new TRPCError({
        code: "FORBIDDEN",
        message: "Companion token lacks trust:read.",
      });
    }

    let approvals: PendingApprovalItem[];
    try {
      approvals = await listOwnApprovals(ctx.companion.userId);
    } catch {
      throw new TRPCError({
        code: "INTERNAL_SERVER_ERROR",
        message: "Approvals could not be loaded.",
      });
    }

    const snapshot = buildCompanionHud(
      approvals.map((approval) => ({
        ...approval,
        target: redactTarget(approval.target, approval.tool),
      })),
      moment().toISOString(),
      receiptsUrl(),
    );
    return { ...snapshot, paired: true as const };
  });
