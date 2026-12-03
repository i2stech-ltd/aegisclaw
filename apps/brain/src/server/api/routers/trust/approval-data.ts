import { z } from "zod";
import { filterOwnApprovals } from "../../../../approval-ownership.mjs";
import { redactTarget } from "../../../../approval-redaction.mjs";
import { env } from "~/env";
import { createGuardianClient } from "~/server/clients/aegis-guardian";
import type { PendingApprovalItem } from "./pendingApprovals.schema";

export { redactTarget };

const rawApproval = z.object({
  intent_hash: z.string(),
  run_id: z.string(),
  run_status: z.string().optional(),
  tool: z.string(),
  target: z.string().optional(),
  risk: z.string().optional(),
  agent_id: z.string(),
  expiry: z.number().int().nullish(),
});

const rawApprovalList = z.object({
  approvals: z.array(rawApproval),
});

/**
 * Guardian GET /approvals is unfiltered. Ownership is enforced here, in the
 * Brain tRPC layer, against the authenticated Better Auth user id.
 */
export async function listOwnApprovals(
  agentId: string,
): Promise<PendingApprovalItem[]> {
  const guardian = createGuardianClient({
    baseUrl: env.AEGIS_GUARDIAN_URL,
    token: env.AEGIS_BRAIN_TOKEN,
  });
  const response = rawApprovalList.parse(await guardian.pendingApprovals());

  return filterOwnApprovals(response.approvals, agentId).map((approval) => ({
    intentHash: approval.intent_hash,
    runId: approval.run_id,
    tool: approval.tool,
    target: redactTarget(approval.target, approval.tool),
    risk: approval.risk ?? "unknown",
    agentId: approval.agent_id,
    expiry: approval.expiry ?? null,
    runStatus: approval.run_status ?? "pending_approval",
  }));
}
